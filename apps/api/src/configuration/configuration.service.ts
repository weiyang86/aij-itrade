// Source scoped resolution adapted to trusted runtime identity and atomic version/audit writes.
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { Prisma, ScopedConfig } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ManagementAccessService } from "../rbac/management-access.service";
import { CONFIGURATION_PERMISSION } from "../../../../scripts/configuration-policy.cjs";
import { CONFIG_SCHEMA, ConfigScope, assertTrustedScope, chooseConfigCandidate, definitionFor, parseTypedConfig, scopeIdFor } from "./configuration-policy";
import { ScopedConfigQueryDto, UpdateProjectProfileDto, UpsertScopedConfigDto } from "./dto";
import { SECRET_PERMISSION } from "../../../../scripts/secret-policy.cjs";
import { SecretRefPort } from "../secret-center/secret-ref";
import { AuthService } from "../auth/auth.service";
import type { AdminRequest } from "../auth/auth.types";
import { PermissionsService } from "../rbac/permissions.service";
import { PluginRuntimeAccessService } from "../plugin-runtime/plugin-runtime-access.service";
import { PLUGIN_SETTINGS_CONFIG_KEY, type PluginSettingsOwnerSave, type PluginSettingsOwnerSnapshot } from "../plugins/ai-itrade/plugin-settings/owner.port";
import { deserializePluginSettings, serializePluginSettings, validProjectDisplayName } from "../plugins/ai-itrade/plugin-settings/contract";
import { projectPluginSettingsOwnerSnapshot } from "../plugins/ai-itrade/plugin-settings/plugin-settings.service";
import { COMMUNICATION_SETTINGS_KEY, clientCommunicationSettings, deserializeCommunicationSettings, serializeCommunicationSettings } from "../plugins/ai-itrade/communication-settings/contract";
import { projectCommunicationSettingsSnapshot } from "../plugins/ai-itrade/communication-settings/service";
import { NEWS_SETTINGS_KEY, NEWS_SECRET_KEY, defaultNewsSettings, newsSettings } from "../plugins/ai-itrade/trade-news-feed/contract";
import { EMAIL_SETTINGS_KEY, EMAIL_USERNAME_KEY, EMAIL_PASSWORD_KEY, parseSaveEmailSettings, type SaveEmailSettings } from "../plugins/ai-itrade/email-settings/contract";
import { readEmailSettingsConfiguration, saveEmailSettingsConfiguration, readNotificationEmailConfiguration, type EmailConfigurationContext } from "../plugins/ai-itrade/email-settings/configuration-operations";
@Injectable()
export class ConfigurationService {
  constructor(private readonly prisma: PrismaService, private readonly access: ManagementAccessService, private readonly runtime: ConfigService, private readonly secrets: SecretRefPort, @Optional() private readonly modules?: ModuleRef) {}
  private async context(tx: Prisma.TransactionClient, allowDisabled = false) {
    const code = this.runtime.getOrThrow<string>("projectId") + "-" + this.runtime.getOrThrow<string>("environment");
    const profile = await tx.projectProfile.findFirst({ where: { code, deletedAt: null, organization: { deletedAt: null } }, include: { organization: true } });
    if (!profile) throw new NotFoundException("Project context is not initialized");
    if (profile.environment !== this.runtime.getOrThrow<string>("environment")) throw new ForbiddenException("Project environment mismatch");
    if (!allowDisabled && (profile.status !== "active" || profile.organization.status !== "active")) throw new ForbiddenException("Project context disabled");
    return { profile, projectId: profile.id, organizationId: profile.organizationId };
  }
  private targets(context: { projectId: string; organizationId: string }, pluginCode = "") {
    return CONFIG_SCOPES_LOCAL.map(scope => ({ scope, scopeId: scopeIdFor(scope, context), pluginCode }));
  }
  private targetsFor(key: string, context: { projectId: string; organizationId: string }) {
    const definition = definitionFor(key);
    if (definition.projectOnly) return [{ scope: "project", scopeId: context.projectId, pluginCode: definition.pluginCode ?? "" }];
    return this.targets(context, definition.pluginCode ?? "");
  }
  private read<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.access.database(() => this.prisma.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 2000, timeout: 2000 }));
  }
  private async safe(row: ScopedConfig, tx: Prisma.TransactionClient) {
    const known = Object.hasOwn(CONFIG_SCHEMA, row.configKey), sensitive = !known || definitionFor(row.configKey).sensitive || row.sensitive || row.valueType === "secretRef";
    return { id: row.id, scope: row.scope, scopeId: row.scopeId, configKey: row.configKey, valueType: row.valueType, isPublic: row.isPublic, sensitive, status: row.status, version: row.version,
      ...(sensitive ? { referenceConfigured: known && row.valueType === "secretRef" && await this.secrets.configuredTrusted(tx, row.configValue) } : { configValue: parseTypedConfig(row.configKey, row.configValue, row.valueType) }) };
  }
  profile() { return this.read(async tx => { const c = await this.context(tx, true); return { id: c.projectId, code: c.profile.code, status: c.profile.status, updatedAt: c.profile.updatedAt, organization: { id: c.organizationId, status: c.profile.organization.status } }; }); }
  list(query: ScopedConfigQueryDto) {
    return this.read(async tx => {
      const c = await this.context(tx); if (query.scopeId && !query.scope) throw new BadRequestException("scope is required");
      if (query.scope) assertTrustedScope(query.scope, query.scopeId, c);
      const rows = await tx.scopedConfig.findMany({ where: { deletedAt: null, OR: [...this.targets(c), ...this.targets(c, "aij-ai"),
        { scope: "project", scopeId: c.projectId, pluginCode: "ai-itrade", configKey: NEWS_SECRET_KEY }], ...(query.scope ? { scope: query.scope } : {}) }, orderBy: [{ scope: "asc" }, { configKey: "asc" }] });
      return Promise.all(rows.map(row => this.safe(row, tx)));
    });
  }
  resolve(key: string) {
    if ([PLUGIN_SETTINGS_CONFIG_KEY, COMMUNICATION_SETTINGS_KEY, NEWS_SETTINGS_KEY, EMAIL_SETTINGS_KEY, EMAIL_USERNAME_KEY, EMAIL_PASSWORD_KEY].includes(key)) throw new ForbiddenException("Use the protected plugin settings entry");
    const def = definitionFor(key); return this.read(async tx => {
      const c = await this.context(tx), rows = await tx.scopedConfig.findMany({ where: { configKey: key, status: "active", deletedAt: null, OR: this.targetsFor(key, c) } });
      const row = chooseConfigCandidate(rows); return row ? { ...await this.safe(row, tx), source: row.scope } : { configKey: key, source: "default", sensitive: def.sensitive, value: def.defaultValue };
    });
  }
  // Backend consumers only. Public/admin projections never call this value-bearing method.
  async resolveTrustedSecret(key: string): Promise<string> {
    if (definitionFor(key).type !== "secretRef") throw new BadRequestException("Secret reference configuration required");
    const ref = await this.read(async tx => {
      const c = await this.context(tx), row = chooseConfigCandidate(await tx.scopedConfig.findMany({ where: { configKey: key, status: "active", deletedAt: null, OR: this.targetsFor(key, c) } }));
      if (!row || row.valueType !== "secretRef") throw new NotFoundException("Configured capability unavailable");
      return parseTypedConfig(key, row.configValue, row.valueType) as string;
    });
    return this.secrets.resolveTrusted(ref);
  }
  publicContext() {
    return this.read(async tx => {
      const c = await this.context(tx), rows = await tx.scopedConfig.findMany({ where: { status: "active", deletedAt: null, OR: this.targets(c) } });
      const values: Record<string, string | number | boolean> = {};
      for (const [key, def] of Object.entries(CONFIG_SCHEMA)) {
        if (!def.public) continue;
        const row = chooseConfigCandidate(rows.filter(row => row.configKey === key));
        // Resolve first, redact second. A private higher scope must not reveal a lower public value.
        if (row) { if (row.sensitive || row.valueType === "secretRef" || !row.isPublic) continue; values[key] = parseTypedConfig(key, row.configValue, row.valueType); }
        else if (def.defaultValue !== undefined) values[key] = def.defaultValue;
      }
      const enabledRow = chooseConfigCandidate(rows.filter(row => row.configKey === "capabilities.publicContextEnabled"));
      if (enabledRow && parseTypedConfig(enabledRow.configKey, enabledRow.configValue, enabledRow.valueType) !== true) throw new ForbiddenException("Public context disabled");
      return { projectCode: c.profile.code, brand: { ...(values["brand.displayName"] !== undefined ? { displayName: values["brand.displayName"] } : {}), ...(values["brand.primaryColor"] !== undefined ? { primaryColor: values["brand.primaryColor"] } : {}), ...(values["brand.logoPath"] !== undefined ? { logoPath: values["brand.logoPath"] } : {}) },
        capabilities: { auth: this.runtime.getOrThrow<{ auth: boolean }>("capabilities").auth, database: this.runtime.getOrThrow<{ database: boolean }>("capabilities").database, storage: this.runtime.getOrThrow<{ storage: boolean }>("capabilities").storage, publicContext: true }, enabledPlugins: this.runtime.getOrThrow<string[]>("enabledPlugins") };
    });
  }
  upsert(key: string, dto: UpsertScopedConfigDto, operator: string, correlationId?: string) {
    if ([PLUGIN_SETTINGS_CONFIG_KEY, COMMUNICATION_SETTINGS_KEY, NEWS_SETTINGS_KEY, EMAIL_SETTINGS_KEY, EMAIL_USERNAME_KEY, EMAIL_PASSWORD_KEY].includes(key)) throw new ForbiddenException("Use the protected plugin settings entry");
    const def = definitionFor(key); parseTypedConfig(key, dto.configValue, dto.valueType);
    if (dto.isPublic && !def.public) throw new BadRequestException("Configuration cannot be public");
    if (def.projectOnly && dto.scope !== "project") throw new BadRequestException("AI configuration must be project scoped");
    return this.access.write(operator, [CONFIGURATION_PERMISSION, ...(def.sensitive ? [SECRET_PERMISSION] : [])], async (tx, actor) => {
      if (dto.scope === "global" && !actor.isSuperAdmin) throw new ForbiddenException("Global configuration requires system administrator");
      const c = await this.context(tx); assertTrustedScope(dto.scope, dto.scopeId, c); const scopeId = scopeIdFor(dto.scope, c);
      if (def.sensitive && !await this.secrets.configuredTrusted(tx, dto.configValue)) throw new BadRequestException("Reference is not configured");
      const row = await this.writeScopedConfig(tx, actor.id, key, dto, scopeId, correlationId);
      return this.safe(row, tx);
    });
  }
  /** Shared original CAS/audit/change primitive. No caller opens another config transaction. */
  private async writeScopedConfig(tx: Prisma.TransactionClient, actorId: string, key: string, dto: UpsertScopedConfigDto, scopeId: string, correlationId?: string) {
    const def = definitionFor(key), pluginCode = def.pluginCode ?? "";
    const where = { scope_scopeId_pluginCode_configKey: { scope: dto.scope, scopeId, pluginCode, configKey: key } }, previous = await tx.scopedConfig.findUnique({ where });
    if (previous?.deletedAt || (previous?.version ?? 0) !== dto.expectedVersion) throw new ConflictException("Configuration version conflict");
    const data = { configValue: dto.configValue, valueType: dto.valueType, isPublic: dto.isPublic, sensitive: def.sensitive, status: dto.status };
    const row = previous ? await tx.scopedConfig.update({ where: { id: previous.id, version: dto.expectedVersion }, data: { ...data, version: { increment: 1 } } }) : await tx.scopedConfig.create({ data: { ...data, configKey: key, name: key, scope: dto.scope, scopeId, pluginCode } });
    const audit = await this.access.audit(tx, actorId, row.id, "scoped_config_updated", "configuration", "scoped_config", correlationId, ["configValue", "isPublic", "status", "version"]);
    await tx.configurationChange.create({ data: { configId: row.id, configVersion: row.version, auditLogId: audit.id, operatorId: actorId, scope: dto.scope, scopeId, pluginCode, configKey: key, changeMetadata: { previousVersion: previous?.version ?? 0, valueType: row.valueType, sensitive: def.sensitive } } });
    return row;
  }
  private portalModules() {
    if (!this.modules) throw new ServiceUnavailableException("Plugin settings owner unavailable");
    return { auth: this.modules.get(AuthService, { strict: false }), permissions: this.modules.get(PermissionsService, { strict: false }), plugins: this.modules.get(PluginRuntimeAccessService, { strict: false }) };
  }
  private async portalSnapshot(tx: Prisma.TransactionClient, c: Awaited<ReturnType<ConfigurationService["context"]>>, key = PLUGIN_SETTINGS_CONFIG_KEY): Promise<PluginSettingsOwnerSnapshot> {
    if (![PLUGIN_SETTINGS_CONFIG_KEY, COMMUNICATION_SETTINGS_KEY, NEWS_SETTINGS_KEY].includes(key)) throw new BadRequestException("Invalid protected settings key");
    const row = await tx.scopedConfig.findUnique({ where: { scope_scopeId_pluginCode_configKey: { scope: "project", scopeId: c.projectId, pluginCode: "ai-itrade", configKey: key } } });
    const installation = await tx.pluginInstallation.findUnique({ where: { projectId_pluginCode: { projectId: c.projectId, pluginCode: "ai-itrade" } } });
    if (!installation || installation.status !== "enabled") throw new ServiceUnavailableException("Plugin settings owner unavailable");
    let auditLogId: string | null = null;
    if (row) {
      if (row.deletedAt || row.status !== "active" || row.valueType !== "string" || row.isPublic || row.sensitive || row.version < 1 || Buffer.byteLength(row.configValue, "utf8") > (key === COMMUNICATION_SETTINGS_KEY ? 24576 : 4096)) throw new ServiceUnavailableException("Plugin settings owner unavailable");
      const change = await tx.configurationChange.findUnique({ where: { configId_configVersion: { configId: row.id, configVersion: row.version } }, include: { auditLog: true } });
      if (!change || change.deletedAt || change.status !== "recorded" || change.scope !== "project" || change.scopeId !== c.projectId || change.pluginCode !== "ai-itrade" || change.configKey !== key || !change.operatorId || !change.auditLogId || change.auditLog?.module !== "configuration" || change.auditLog.action !== "scoped_config_updated" || change.auditLog.status !== "success" || change.auditLog.resourceId !== row.id || change.auditLog.userId !== change.operatorId) throw new ServiceUnavailableException("Plugin settings owner unavailable");
      auditLogId = change.auditLogId;
    }
    // Explicit product display default only when no override exists. Never truncate,
    // rename ProjectProfile, or fall back from a corrupt existing configuration.
    const snapshot = { projectDisplayName: validProjectDisplayName(c.profile.name) ? c.profile.name : "AI-iTrade", configValue: row?.configValue ?? null, version: row?.version ?? 0, updatedAt: row?.updatedAt ?? null, auditLogId, canEdit: true,
      lifecycle: { status: installation.status, version: installation.version, updatedAt: installation.updatedAt } } as const;
    if (key === NEWS_SETTINGS_KEY) newsSettings(snapshot.configValue === null ? defaultNewsSettings() : JSON.parse(snapshot.configValue));
    else if (key === COMMUNICATION_SETTINGS_KEY) projectCommunicationSettingsSnapshot(snapshot);
    else projectPluginSettingsOwnerSnapshot(snapshot); // Reject malformed projections BEFORE commit.
    return snapshot;
  }
  private portalAdmin<T>(request: AdminRequest, operation: (tx: Prisma.TransactionClient, c: Awaited<ReturnType<ConfigurationService["context"]>>) => Promise<T>) {
    const claims = request.adminSession;
    if (!claims || !request.user?.id || request.user.id !== claims.sub || !claims.sessionId || !["cookie", "bearer"].includes(claims.transport)) throw new UnauthorizedException("Administrator session required");
    const owners = this.portalModules();
    return this.access.write(claims.sub, [CONFIGURATION_PERMISSION], async tx => {
      const c = await this.context(tx);
      const check = async () => {
        await owners.auth.assertSessionInTransaction(tx, claims);
        await owners.permissions.authorizeInTransaction(tx, claims.sub, [CONFIGURATION_PERMISSION]);
        if ((await this.context(tx)).projectId !== c.projectId || await owners.plugins.projectId(tx) !== c.projectId) throw new ForbiddenException("Project scope changed");
        await owners.plugins.assertEnabledInTransaction(tx, c.projectId, "ai-itrade");
      };
      await check(); const result = await operation(tx, c); await check();
      // Permission/project/plugin awaits may cross the session expiry boundary.
      // The original real-clock session assertion is the final await before commit.
      await owners.auth.assertSessionInTransaction(tx, claims); return result;
    });
  }
  readITradePortalSettings(request: AdminRequest) { return this.portalAdmin(request, (tx, c) => this.portalSnapshot(tx, c)); }
  private emailContext(tx: Prisma.TransactionClient, projectId: string, canManageSecrets: boolean): EmailConfigurationContext {
    return { tx, projectId, secrets: this.secrets, canManageSecrets, identity: {
      projectId: this.runtime.getOrThrow<string>("projectId"), environment: this.runtime.getOrThrow<string>("environment"),
      namespace: this.runtime.getOrThrow<string>("namespace"), repositoryRoot: this.runtime.getOrThrow<string>("repositoryRoot"),
    } };
  }
  private emailAdmin<Result>(request: AdminRequest, changeSecrets: boolean, operation: (context: EmailConfigurationContext) => Promise<Result>) {
    return this.portalAdmin(request, async (tx, context) => {
      const owners = this.portalModules();
      const check = async () => {
        await owners.plugins.assertEnabledInTransaction(tx, context.projectId, "aij-notification");
        if (changeSecrets) await owners.permissions.authorizeInTransaction(tx, request.user!.id, [SECRET_PERMISSION]);
      };
      await check();
      const actor = await owners.permissions.resolveInTransaction(tx, request.user!.id);
      const result = await operation(this.emailContext(tx, context.projectId, actor.effectivePermissions.includes(SECRET_PERMISSION)));
      await check();
      return result;
    });
  }
  readITradeEmailSettings(request: AdminRequest) {
    return this.emailAdmin(request, false, readEmailSettingsConfiguration);
  }
  saveITradeEmailSettings(request: AdminRequest, raw: SaveEmailSettings) {
    let input: SaveEmailSettings;
    try { input = parseSaveEmailSettings(raw); } catch { throw new BadRequestException("Invalid email settings"); }
    return this.emailAdmin(request, Object.keys(input.credentialRefs ?? {}).length > 0, context =>
      saveEmailSettingsConfiguration(context, input, (key, value, valueType, expectedVersion, status) =>
        this.writeScopedConfig(context.tx, request.user!.id, key, {
          scope: "project", scopeId: context.projectId, configValue: value, valueType, expectedVersion, isPublic: false, status,
        }, context.projectId, request.correlationId)));
  }
  readNotificationEmailConfiguration() {
    return this.read(async tx => {
      if (!this.modules) throw new ServiceUnavailableException("Email configuration unavailable");
      const context = await this.context(tx);
      const plugins = this.modules.get(PluginRuntimeAccessService, { strict: false });
      const check = async () => {
        if (await plugins.projectId(tx) !== context.projectId || (await this.context(tx)).projectId !== context.projectId) throw new ForbiddenException("Project scope changed");
        await plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
        await plugins.assertEnabledInTransaction(tx, context.projectId, "aij-notification");
      };
      await check();
      const result = await readNotificationEmailConfiguration(this.emailContext(tx, context.projectId, false));
      await check();
      return result;
    });
  }
  readITradeNewsSettings(request: AdminRequest) { return this.portalAdmin(request, async (tx, c) => this.newsSnapshot(await this.portalSnapshot(tx, c, NEWS_SETTINGS_KEY))); }
  private newsSnapshot(s: PluginSettingsOwnerSnapshot) { return { settings: newsSettings(s.configValue === null ? defaultNewsSettings() : JSON.parse(s.configValue)), version: s.version, updatedAt: s.updatedAt, auditLogId: s.auditLogId }; }
  async readITradeNewsSettingsInTransaction(tx: Prisma.TransactionClient, projectId: string) {
    const c = await this.context(tx); if (c.projectId !== projectId) throw new ForbiddenException("Project scope changed");
    await this.portalModules().plugins.assertEnabledInTransaction(tx, c.projectId, "ai-itrade");
    return this.newsSnapshot(await this.portalSnapshot(tx, c, NEWS_SETTINGS_KEY));
  }
  saveITradeNewsSettings(request: AdminRequest, raw: unknown) {
    const input = raw as { settings?: unknown; expectedVersion?: number };
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).sort().join() !== 'expectedVersion,settings' ||
        !Number.isSafeInteger(input.expectedVersion) || Number(input.expectedVersion) < 0 || Number(input.expectedVersion) >= 2147483647) throw new BadRequestException("Invalid news settings");
    const configValue = JSON.stringify(newsSettings(input.settings));
    return this.portalAdmin(request, async (tx, c) => {
      await this.portalSnapshot(tx, c, NEWS_SETTINGS_KEY);
      await this.writeScopedConfig(tx, request.user!.id, NEWS_SETTINGS_KEY, { scope: 'project', scopeId: c.projectId, configValue,
        expectedVersion: input.expectedVersion!, valueType: 'string', isPublic: false, status: 'active' }, c.projectId, request.correlationId);
      return this.newsSnapshot(await this.portalSnapshot(tx, c, NEWS_SETTINGS_KEY));
    });
  }
  readITradeCommunicationSettings(request: AdminRequest) { return this.portalAdmin(request, (tx, c) => this.portalSnapshot(tx, c, COMMUNICATION_SETTINGS_KEY)); }
  saveITradeCommunicationSettings(request: AdminRequest, input: PluginSettingsOwnerSave) {
    if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 || input.expectedVersion >= 2147483647 || typeof input.configValue !== "string" || Buffer.byteLength(input.configValue, "utf8") > 24576) throw new BadRequestException("Invalid communication settings");
    try { if (serializeCommunicationSettings(deserializeCommunicationSettings(input.configValue)) !== input.configValue) throw new Error(); } catch { throw new BadRequestException("Invalid communication settings"); }
    return this.portalAdmin(request, async (tx, c) => {
      await this.portalSnapshot(tx, c, COMMUNICATION_SETTINGS_KEY);
      await this.writeScopedConfig(tx, request.user!.id, COMMUNICATION_SETTINGS_KEY, { scope: "project", scopeId: c.projectId, configValue: input.configValue, expectedVersion: input.expectedVersion, valueType: "string", isPublic: false, status: "active" }, c.projectId, request.correlationId);
      const snapshot = await this.portalSnapshot(tx, c, COMMUNICATION_SETTINGS_KEY);
      if (snapshot.version !== input.expectedVersion + 1 || snapshot.configValue !== input.configValue) throw new ServiceUnavailableException("Communication settings owner unavailable");
      return snapshot;
    });
  }
  async readITradeCommunicationSettingsInTransaction(tx: Prisma.TransactionClient, trustedProjectId: string) {
    const c = await this.context(tx), owners = this.portalModules();
    if (c.projectId !== trustedProjectId || await owners.plugins.projectId(tx) !== trustedProjectId) throw new ForbiddenException("Project scope changed");
    await owners.plugins.assertEnabledInTransaction(tx, c.projectId, "ai-itrade");
    const portal = projectPluginSettingsOwnerSnapshot(await this.portalSnapshot(tx, c));
    const snapshot = projectCommunicationSettingsSnapshot(await this.portalSnapshot(tx, c, COMMUNICATION_SETTINGS_KEY));
    return { settings: clientCommunicationSettings(snapshot, portal.settings.defaultBusinessLanguage), projectDefaultLanguage: portal.settings.defaultBusinessLanguage };
  }
  saveITradePortalSettings(request: AdminRequest, input: PluginSettingsOwnerSave) {
    if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 || input.expectedVersion >= 2147483647 || typeof input.configValue !== "string" || Buffer.byteLength(input.configValue, "utf8") > 4096) throw new BadRequestException("Invalid plugin settings");
    try { if (serializePluginSettings(deserializePluginSettings(input.configValue)) !== input.configValue) throw new Error(); } catch { throw new BadRequestException("Invalid plugin settings"); }
    return this.portalAdmin(request, async (tx, c) => {
      await this.portalSnapshot(tx, c); // Never reactivate a deleted/disabled/corrupt row.
      await this.writeScopedConfig(tx, request.user!.id, PLUGIN_SETTINGS_CONFIG_KEY, { scope: "project", scopeId: c.projectId, configValue: input.configValue, expectedVersion: input.expectedVersion, valueType: "string", isPublic: false, status: "active" }, c.projectId, request.correlationId);
      const snapshot = await this.portalSnapshot(tx, c);
      if (snapshot.version !== input.expectedVersion + 1 || snapshot.configValue !== input.configValue) throw new ServiceUnavailableException("Plugin settings owner unavailable");
      return snapshot;
    });
  }
  /** Trusted in-process projection only; caller owns the live client transaction/fences. */
  async readITradePortalSettingsInTransaction(tx: Prisma.TransactionClient, trustedProjectId: string) {
    const c = await this.context(tx), owners = this.portalModules();
    if (c.projectId !== trustedProjectId || await owners.plugins.projectId(tx) !== trustedProjectId) throw new ForbiddenException("Project scope changed");
    await owners.plugins.assertEnabledInTransaction(tx, c.projectId, "ai-itrade");
    const projected = projectPluginSettingsOwnerSnapshot(await this.portalSnapshot(tx, c));
    return { settings: projected.settings, version: projected.version, source: projected.source };
  }
  updateProfile(dto: UpdateProjectProfileDto, operator: string, correlationId?: string) {
    return this.access.write(operator, [CONFIGURATION_PERMISSION], async (tx, actor) => {
      if (!actor.isSuperAdmin) throw new ForbiddenException("System administrator required");
      const c = await this.context(tx, true), expected = new Date(dto.expectedUpdatedAt);
      if (c.profile.updatedAt.getTime() !== expected.getTime()) throw new ConflictException("Project profile version conflict");
      // Force a different millisecond even for an immediate no-op status update.
      const updatedAt = new Date(Math.max(Date.now(), expected.getTime() + 1));
      await tx.projectProfile.update({ where: { id: c.projectId, updatedAt: expected }, data: { status: dto.status, updatedAt } });
      const audit = await this.access.audit(tx, actor.id, c.projectId, "project_status_updated", "configuration", "project_profile", correlationId, ["status"]);
      await tx.configurationChange.create({ data: { scope: "project", scopeId: c.projectId, configKey: "project.profile", operatorId: actor.id, auditLogId: audit.id, changeMetadata: { fields: ["status"], status: dto.status } } });
      return { id: c.projectId, status: dto.status, updatedAt };
    });
  }
  changes() { return this.read(async tx => { const c = await this.context(tx); return tx.configurationChange.findMany({ where: { OR: [...this.targets(c), ...this.targets(c, "aij-ai")], deletedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100, select: { id: true, scope: true, scopeId: true, pluginCode: true, configKey: true, configId: true, configVersion: true, auditLogId: true, operatorId: true, createdAt: true } }); }); }
}
const CONFIG_SCOPES_LOCAL: readonly ConfigScope[] = ["global", "organization", "project"];
