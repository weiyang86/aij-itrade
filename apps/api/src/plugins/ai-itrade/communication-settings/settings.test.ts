import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { ConfigurationService } from "../../../configuration/configuration.service";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { CommunicationSettingsAdminController } from "./controllers";
import { COMMUNICATION_CAPABILITIES, clientCommunicationSettings, defaultCommunicationSettings, parseClientCommunicationSettings, parseCommunicationSettings, parseSaveCommunicationSettings, serializeCommunicationSettings } from "./contract";
import { CommunicationSettingsService, projectCommunicationSettingsSnapshot } from "./service";
import type { PluginSettingsOwnerSnapshot } from "../plugin-settings/owner.port";
const raw = (patch = {}): PluginSettingsOwnerSnapshot => ({ projectDisplayName: "合成项目", configValue: null, version: 0, updatedAt: null, auditLogId: null, canEdit: true, lifecycle: { status: "enabled", version: "0.1", updatedAt: new Date() }, ...patch });
const request = { user: { id: "sys-A" }, adminSession: { sub: "sys-A" } } as AdminRequest;
test("actual producer -> shared client contract excludes internal path/audit and cannot enable fake channel capability", () => {
  const snapshot = projectCommunicationSettingsSnapshot(raw());
  const client = clientCommunicationSettings(snapshot, "vi"); assert.deepEqual(parseClientCommunicationSettings(client), client);
  assert.equal(client.projectDefaultLanguage, "vi"); assert.equal(client.channels.length, 3); assert.deepEqual(client.capabilities, COMMUNICATION_CAPABILITIES);
  assert.doesNotMatch(JSON.stringify(client), /callbackPath|webhooks|auditLogId|configValue/);
  assert.throws(() => parseClientCommunicationSettings({ ...client, capabilities: { ...client.capabilities, externalSend: true } }));
  assert.throws(() => projectCommunicationSettingsSnapshot(raw({ version: 1 })) , ServiceUnavailableException);
  assert.throws(() => projectCommunicationSettingsSnapshot(raw({ configValue: serializeCommunicationSettings(defaultCommunicationSettings()) })), ServiceUnavailableException);
});
test("strict settings reject arbitrary scope, secret, URL, malformed template and unsupported version before persistence", () => {
  const settings = defaultCommunicationSettings(); assert.deepEqual(parseCommunicationSettings(JSON.parse(serializeCommunicationSettings(settings))), settings);
  for (const input of [{ ...settings, enterpriseId: "other" }, { ...settings, replyMode: "auto" }, { ...settings, channels: { ...settings.channels, email: settings.channels.wecom } },
    ...["https://evil.test/receiver", "//evil.test", "/a/../b", "/a?secret=x"].map(callbackPath => ({ ...settings, channels: { ...settings.channels, telegram: { ...settings.channels.telegram, callbackPath } } })),
    ...["<script>x</script>", "x".repeat(1001), "Bearer abcdefghijklmnopqrstuvwxyz"].map(zh => ({ ...settings, templates: { ...settings.templates, zh } }))]) assert.throws(() => parseCommunicationSettings(input));
  for (const expectedVersion of [-1, "0", 0.5, 2147483647, null]) assert.throws(() => parseSaveCommunicationSettings({ settings, expectedVersion }));
});
test("Admin forwards exact original caller/canonical CAS; member projection uses original trusted enterprise transaction", async () => {
  const events: unknown[] = [], tx = {};
  const snapshot = raw();
  const service = new CommunicationSettingsService({ read: async r => { assert.equal(r, request); return snapshot; }, save: async (r, input) => { assert.equal(r, request); events.push(input); return raw({ version: 1, configValue: input.configValue, updatedAt: new Date("2026-12-02T12:00:00Z"), auditLogId: "audit-A" }); },
    readInTransaction: async (actual, projectId) => { assert.equal(actual, tx); assert.equal(projectId, "trusted-project"); return { settings: clientCommunicationSettings(projectCommunicationSettingsSnapshot(snapshot), "en"), projectDefaultLanguage: "en" }; } },
    { run: async (_r, action, intent, callback) => { assert.equal(action, "view"); assert.deepEqual(intent, { enterpriseId: "25584760-4e63-5b97-ade6-0bfb654f1e75", kind: "marketing-task", event: "marketing-task.communication-settings" }); return callback({ tx, projectId: "trusted-project" } as never); } });
  assert.equal((await service.read(request, {})).version, 0);
  assert.equal((await service.save(request, { settings: defaultCommunicationSettings(), expectedVersion: 0 }, {})).version, 1);
  assert.equal(events.length, 1);
  assert.equal((await service.client({} as never, { enterpriseId: "25584760-4e63-5b97-ade6-0bfb654f1e75" })).projectDefaultLanguage, "en");
  await assert.rejects(service.read({} as never, {}), UnauthorizedException);
  await assert.rejects(service.read(request, { workspaceId: "forged" }), BadRequestException);
  await assert.rejects(service.save(request, { settings: defaultCommunicationSettings(), expectedVersion: 0, secretRef: "forged" }, {}), BadRequestException);
});
test("protected key cannot bypass dedicated owner and static Admin permission remains declared", () => {
  const owner = new ConfigurationService({} as never, {} as never, {} as never, {} as never);
  assert.throws(() => owner.resolve("itrade.communication.settings"), ForbiddenException);
  assert.throws(() => owner.upsert("itrade.communication.settings", {} as never, "sys-A"), ForbiddenException);
  assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, CommunicationSettingsAdminController), ["admin.config.manage"]);
});
