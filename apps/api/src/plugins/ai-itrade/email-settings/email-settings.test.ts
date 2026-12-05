import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { defaultEmailSettings, EMAIL_PASSWORD_KEY, EMAIL_SETTINGS_KEY, EMAIL_USERNAME_KEY, parseSaveEmailSettings, type EmailSettingsSnapshot } from "./contract";
import { readEmailSettingsConfiguration, readNotificationEmailConfiguration, saveEmailSettingsConfiguration, type EmailConfigurationContext, type EmailConfigurationWrite } from "./configuration-operations";
import { EmailSettingsController } from "./controller";
import { EmailSettingsService } from "./service";

const username = "env://AIJ_SECRET_AI_ITRADE_TEST_MAIL_USERNAME", password = "env://AIJ_SECRET_AI_ITRADE_TEST_MAIL_PASSWORD";
const request = { user: { id: "sys-A" }, adminSession: { sub: "sys-A", sessionId: "session-A" } } as AdminRequest;
const settings = () => ({ ...defaultEmailSettings(), enabled: true, host: "smtp.example.com", from: "noreply@example.com", clientOrigin: "https://trade.example.com" });
const snapshot = (): EmailSettingsSnapshot => ({ settings: defaultEmailSettings(), version: 0, updatedAt: null, auditLogId: null,
  credentials: { username: false, password: false }, canEdit: true, canManageSecrets: true, externalVerification: "not_run" });

function fixture() {
  const rows = new Map<string, Record<string, unknown>>(), audits = new Map<string, Record<string, unknown>>();
  const writes: string[] = [];
  const context: EmailConfigurationContext = { projectId: "project-A", canManageSecrets: true,
    identity: { projectId: "ai-itrade", environment: "test", namespace: "isolated", repositoryRoot: "/isolated" },
    secrets: { configuredTrusted: async (_transaction, reference) => [username, password].includes(reference) } as EmailConfigurationContext["secrets"],
    tx: {
      pluginInstallation: { findUnique: async () => ({ status: "enabled" }) },
      scopedConfig: { findUnique: async ({ where }: { where: { scope_scopeId_pluginCode_configKey: { configKey: string } } }) => rows.get(where.scope_scopeId_pluginCode_configKey.configKey) ?? null },
      configurationChange: { findUnique: async ({ where }: { where: { configId_configVersion: { configId: string } } }) => audits.get(where.configId_configVersion.configId) }
    } as unknown as Prisma.TransactionClient };
  const write: EmailConfigurationWrite = async (key, value, valueType, expectedVersion, status) => {
    const previous = rows.get(key);
    if ((previous?.version ?? 0) !== expectedVersion) throw new ConflictException();
    const row = { id: key, scope: "project", scopeId: "project-A", pluginCode: "aij-notification", configKey: key,
      configValue: value, valueType, version: expectedVersion + 1, status, sensitive: valueType === "secretRef", isPublic: false,
      updatedAt: new Date("2026-12-05T00:00:00Z"), deletedAt: null };
    rows.set(key, row); writes.push(key);
    audits.set(key, { status: "recorded", scope: "project", scopeId: "project-A", pluginCode: "aij-notification", configKey: key,
      auditLogId: "audit-A", operatorId: "sys-A", auditLog: { module: "configuration", action: "scoped_config_updated", status: "success", resourceType: "scoped_config", resourceId: key, userId: "sys-A" } });
    return row;
  };
  return { context, write, rows, audits, writes };
}
test("mail DTO rejects credentials, arbitrary scopes, URL tricks, extra fields and non-reference values", () => {
  const base = { settings: settings(), expectedVersion: 0 };
  for (const patch of [{ password: "PRIVATE" }, { workspaceId: "other" }, { expectedVersion: -1 }, { credentialRefs: { password: "PRIVATE" } },
    { credentialRefs: { username, token: "PRIVATE" } }, { settings: { ...settings(), password: "PRIVATE" } }]) assert.throws(() => parseSaveEmailSettings({ ...base, ...patch }));
  assert.deepEqual(parseSaveEmailSettings({ ...base, credentialRefs: { username, password } }).credentialRefs, { username, password });
});
test("original config write callback receives separate SecretRef rows; fresh runtime read reflects enabled config and credential state", async () => {
  const harness = fixture();
  assert.equal((await readEmailSettingsConfiguration(harness.context)).version, 0);
  const saved = await saveEmailSettingsConfiguration(harness.context, { settings: settings(), expectedVersion: 0, credentialRefs: { username, password } }, harness.write);
  assert.deepEqual(harness.writes, [EMAIL_USERNAME_KEY, EMAIL_PASSWORD_KEY, EMAIL_SETTINGS_KEY]);
  assert.equal(saved.version, 1); assert.equal(saved.auditLogId, "audit-A"); assert.deepEqual(saved.credentials, { username: true, password: true });
  assert.doesNotMatch(JSON.stringify(saved), /env:\/\/|PRIVATE/);
  assert.equal(harness.rows.get(EMAIL_USERNAME_KEY)?.valueType, "secretRef"); assert.equal(harness.rows.get(EMAIL_PASSWORD_KEY)?.sensitive, true);
  assert.equal(harness.rows.get(EMAIL_SETTINGS_KEY)?.configValue, JSON.stringify(settings()));
  assert.deepEqual((await readNotificationEmailConfiguration(harness.context))?.settings, settings());
  await saveEmailSettingsConfiguration(harness.context, { settings: { ...settings(), enabled: false }, expectedVersion: 1 }, harness.write);
  assert.equal(await readNotificationEmailConfiguration(harness.context), null);
  assert.equal(harness.writes.length, 4);
});
test("stale CAS, wrong namespace, missing credential and missing secret permission fail closed", async () => {
  const harness = fixture();
  await assert.rejects(saveEmailSettingsConfiguration(harness.context, { settings: settings(), expectedVersion: 1 }, harness.write), ConflictException);
  await assert.rejects(saveEmailSettingsConfiguration({ ...harness.context, canManageSecrets: false }, { settings: settings(), expectedVersion: 0, credentialRefs: { username } }, harness.write), ForbiddenException);
  await assert.rejects(saveEmailSettingsConfiguration(harness.context, { settings: settings(), expectedVersion: 0, credentialRefs: { username: "env://AIJ_SECRET_OTHER_TEST_MAIL_USERNAME" } }, harness.write), BadRequestException);
  assert.equal(harness.writes.length, 0);
  await assert.rejects(saveEmailSettingsConfiguration(harness.context, { settings: settings(), expectedVersion: 0 }, harness.write), BadRequestException);
  assert.equal(harness.writes.length, 0);
});
test("malformed persisted data or missing original change/audit evidence cannot become usable SMTP config", async () => {
  const harness = fixture();
  await saveEmailSettingsConfiguration(harness.context, { settings: settings(), expectedVersion: 0, credentialRefs: { username, password } }, harness.write);
  const rebound = harness.audits.get(EMAIL_USERNAME_KEY)!;
  rebound.pluginCode = "";
  rebound.auditLog = { ...(rebound.auditLog as object), module: "secret-center", action: "secret_reference_rebound" };
  assert.equal((await readEmailSettingsConfiguration(harness.context)).credentials.username, true);
  harness.audits.delete(EMAIL_PASSWORD_KEY);
  await assert.rejects(readEmailSettingsConfiguration(harness.context), ServiceUnavailableException);
  const broken = fixture(); await broken.write(EMAIL_SETTINGS_KEY, '{"password":"PRIVATE"}', "string", 0, "active");
  await assert.rejects(readNotificationEmailConfiguration(broken.context), ServiceUnavailableException);
});
test("service preserves original admin/session request, CAS failures and projection; controller uses original config permission", async () => {
  let called = 0;
  const service = new EmailSettingsService({ async read(actual) { assert.equal(actual, request); called += 1; return { ...snapshot(), private: "PRIVATE" }; },
    async save() { throw new ConflictException(); } });
  const result = await service.read(request); assert.doesNotMatch(JSON.stringify(result), /PRIVATE/); assert.equal(called, 1);
  await assert.rejects(service.read({} as AdminRequest), UnauthorizedException);
  await assert.rejects(service.read(request, { projectId: "other" }), BadRequestException);
  await assert.rejects(service.save(request, { settings: settings(), expectedVersion: 0 }), ConflictException);
  assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, EmailSettingsController), ["admin.config.manage"]);
  assert.equal(Reflect.getMetadata("path", EmailSettingsController), "admin/plugins/ai-itrade/plugin-settings/email");
});
