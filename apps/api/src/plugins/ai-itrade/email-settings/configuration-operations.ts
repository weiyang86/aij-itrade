import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import type { Prisma, ScopedConfig } from "@prisma/client";
import { assertOwnedRef, type SecretIdentity, type SecretRefPort } from "../../../secret-center/secret-ref";
import type { NotificationEmailConfiguration } from "../../aij-notification/smtp/email-configuration.port";
import { defaultEmailSettings, EMAIL_PASSWORD_KEY, EMAIL_SETTINGS_KEY, EMAIL_USERNAME_KEY, parseEmailSettings,
  parseSaveEmailSettings, type EmailSettingsSnapshot, type SaveEmailSettings } from "./contract";

export type EmailConfigurationContext = Readonly<{
  tx: Prisma.TransactionClient;
  projectId: string;
  identity: SecretIdentity;
  secrets: SecretRefPort;
  canManageSecrets: boolean;
}>;
export type EmailConfigurationWrite = (key: string, value: string, valueType: "string" | "secretRef", expectedVersion: number,
  status: "active" | "disabled") => Promise<unknown>;
const pluginCode = "aij-notification";

async function rowFor(context: EmailConfigurationContext, key: string, secret: boolean) {
  const { tx, projectId } = context;
  const row = await tx.scopedConfig.findUnique({ where: { scope_scopeId_pluginCode_configKey: { scope: "project", scopeId: projectId, pluginCode, configKey: key } } });
  if (!row) return null;
  if (row.deletedAt || row.scope !== "project" || row.scopeId !== projectId || row.pluginCode !== pluginCode || row.configKey !== key ||
      row.isPublic || row.sensitive !== secret || row.valueType !== (secret ? "secretRef" : "string") || row.version < 1 ||
      !["active", ...(secret ? ["disabled"] : [])].includes(row.status) || Buffer.byteLength(row.configValue, "utf8") > 4096) throw new ServiceUnavailableException("Email configuration unavailable");
  const change = await tx.configurationChange.findUnique({ where: { configId_configVersion: { configId: row.id, configVersion: row.version } }, include: { auditLog: true } });
  const audit = change?.auditLog;
  const rebound = secret && audit?.module === "secret-center" && audit.action === "secret_reference_rebound";
  if (!change || change.deletedAt || change.status !== "recorded" || change.scope !== "project" || change.scopeId !== projectId ||
      !(change.pluginCode === pluginCode || rebound && change.pluginCode === "") || change.configKey !== key || !change.operatorId || !audit || audit.status !== "success" ||
      audit.resourceType !== "scoped_config" || audit.resourceId !== row.id || audit.userId !== change.operatorId ||
      !(audit.module === "configuration" && audit.action === "scoped_config_updated" ||
        rebound)) throw new ServiceUnavailableException("Email configuration unavailable");
  if (secret) assertOwnedRef(row.configValue, context.identity);
  return { row, auditLogId: change.auditLogId };
}

async function load(context: EmailConfigurationContext) {
  const installation = await context.tx.pluginInstallation.findUnique({ where: { projectId_pluginCode: { projectId: context.projectId, pluginCode } } });
  if (!installation || installation.status !== "enabled") throw new ServiceUnavailableException("Notification plugin unavailable");
  const settings = await rowFor(context, EMAIL_SETTINGS_KEY, false);
  const username = await rowFor(context, EMAIL_USERNAME_KEY, true);
  const password = await rowFor(context, EMAIL_PASSWORD_KEY, true);
  let parsed;
  try {
    parsed = settings ? parseEmailSettings(JSON.parse(settings.row.configValue)) : defaultEmailSettings();
    if (settings && JSON.stringify(parsed) !== settings.row.configValue) throw new Error();
  } catch { throw new ServiceUnavailableException("Email configuration unavailable"); }
  const configured = async (value: { row: ScopedConfig } | null) => value?.row.status === "active" && await context.secrets.configuredTrusted(context.tx, value.row.configValue);
  const credentials = { username: !!await configured(username), password: !!await configured(password) };
  const snapshot: EmailSettingsSnapshot = { settings: parsed, version: settings?.row.version ?? 0, updatedAt: settings?.row.updatedAt.toISOString() ?? null,
    auditLogId: settings?.auditLogId ?? null, credentials, canEdit: true, canManageSecrets: context.canManageSecrets, externalVerification: "not_run" };
  const configuration: NotificationEmailConfiguration | null = parsed.enabled && credentials.username && credentials.password && username && password
    ? { settings: parsed, usernameRef: username.row.configValue, passwordRef: password.row.configValue } : null;
  return { snapshot, configuration, username, password };
}

export async function readEmailSettingsConfiguration(context: EmailConfigurationContext): Promise<EmailSettingsSnapshot> {
  return (await load(context)).snapshot;
}
export async function readNotificationEmailConfiguration(context: EmailConfigurationContext): Promise<NotificationEmailConfiguration | null> {
  return (await load(context)).configuration;
}
export async function saveEmailSettingsConfiguration(context: EmailConfigurationContext, raw: SaveEmailSettings, write: EmailConfigurationWrite): Promise<EmailSettingsSnapshot> {
  let input;
  try { input = parseSaveEmailSettings(raw); } catch { throw new BadRequestException("Invalid email settings"); }
  const before = await load(context);
  if (before.snapshot.version !== input.expectedVersion) throw new ConflictException("Email configuration version conflict");
  if (Object.keys(input.credentialRefs ?? {}).length && !context.canManageSecrets) throw new ForbiddenException("Secret management permission required");
  const credentials = { ...before.snapshot.credentials };
  for (const field of ["username", "password"] as const) {
    if (!input.credentialRefs || !Object.hasOwn(input.credentialRefs, field)) continue;
    const reference = input.credentialRefs[field];
    if (reference === null) { credentials[field] = false; continue; }
    try {
      assertOwnedRef(reference!, context.identity);
      credentials[field] = await context.secrets.configuredTrusted(context.tx, reference!);
      if (!credentials[field]) throw new Error();
    } catch { throw new BadRequestException("Reference is not configured"); }
  }
  if (input.settings.enabled && (!credentials.username || !credentials.password)) throw new BadRequestException("Email credentials are not configured");
  for (const [field, key] of [["username", EMAIL_USERNAME_KEY], ["password", EMAIL_PASSWORD_KEY]] as const) {
    if (!input.credentialRefs || !Object.hasOwn(input.credentialRefs, field)) continue;
    const reference = input.credentialRefs[field];
    const previous = before[field]?.row;
    if (reference === null) {
      if (previous) await write(key, previous.configValue, "secretRef", previous.version, "disabled");
    } else {
      await write(key, reference!, "secretRef", previous?.version ?? 0, "active");
    }
  }
  await write(EMAIL_SETTINGS_KEY, JSON.stringify(input.settings), "string", input.expectedVersion, "active");
  const result = await readEmailSettingsConfiguration(context);
  if (result.settings.enabled && (!result.credentials.username || !result.credentials.password)) throw new BadRequestException("Email credentials are not configured");
  if (result.version !== input.expectedVersion + 1 || JSON.stringify(result.settings) !== JSON.stringify(input.settings)) throw new ServiceUnavailableException("Email configuration unavailable");
  return result;
}
