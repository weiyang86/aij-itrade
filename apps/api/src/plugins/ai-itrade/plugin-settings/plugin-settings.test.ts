import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { CLIENT_MODULE_IDS, deserializePluginSettings, parsePluginSettings, parsePluginSettingsSnapshot, serializePluginSettings, validProjectDisplayName } from "./contract";
import { pluginSettingsDto } from "./dto";
import { PLUGIN_SETTINGS_CONFIG_KEY, PLUGIN_SETTINGS_PERMISSION, type PluginSettingsOwner, type PluginSettingsOwnerSave, type PluginSettingsOwnerSnapshot } from "./owner.port";
import { PluginSettingsController } from "./plugin-settings.controller";
import { PluginSettingsService } from "./plugin-settings.service";

const request = (suffix = "A") => ({ user: { id: `sys-${suffix}` }, adminSession: { sub: `sys-${suffix}`, sessionId: `session-${suffix}` }, correlationId: `correlation-${suffix}` }) as AdminRequest;
const settings = () => ({ projectDisplayName: "AI-iTrade 门户", defaultBusinessLanguage: "zh", hiddenClientModules: [] });
const snapshot = (patch: Partial<PluginSettingsOwnerSnapshot> = {}): PluginSettingsOwnerSnapshot => ({
  projectDisplayName: "真实项目名称", configValue: null, version: 0, updatedAt: null, auditLogId: null, canEdit: true,
  lifecycle: { status: "enabled", version: "0.1.0", updatedAt: new Date("2026-11-30T00:00:00Z") }, ...patch,
});
/** Unit port double only: original database/CAS/session/audit fencing belongs to root acceptance. */
function fixture() {
  let persisted = snapshot();
  const calls: { kind: "read" | "save"; request: AdminRequest; input?: PluginSettingsOwnerSave }[] = [];
  const owner: PluginSettingsOwner = {
    async read(r) { calls.push({ kind: "read", request: r }); return persisted; },
    async save(r, input) {
      calls.push({ kind: "save", request: r, input });
      if (input.expectedVersion !== persisted.version) throw new ConflictException();
      persisted = snapshot({ configValue: input.configValue, version: persisted.version + 1,
        updatedAt: "2026-11-30T08:00:00+08:00", auditLogId: `audit-${persisted.version + 1}` });
      return persisted;
    },
  };
  return { owner, calls, service: new PluginSettingsService(owner) };
}
test("DTO -> canonical JSON -> client settings validator uses the exact three fields and deduplicated fixed modules", () => {
  const dto = pluginSettingsDto({ ...settings(), hiddenClientModules: ["inbox", "marketing-tasks", "inbox"], expectedVersion: 0 });
  const { expectedVersion, ...value } = dto;
  assert.equal(expectedVersion, 0);
  const json = serializePluginSettings(value);
  assert.equal(json, '{"projectDisplayName":"AI-iTrade 门户","defaultBusinessLanguage":"zh","hiddenClientModules":["marketing-tasks","inbox"]}');
  assert.deepEqual(deserializePluginSettings(json), value);
  assert.deepEqual(CLIENT_MODULE_IDS, ["marketing-tasks", "trade-documents", "business-overview", "business-questions", "marketing-collaboration", "trade-collaboration", "campaigns", "enterprise-knowledge", "trade-news", "knowledge-sharing", "shared-knowledge-questions", "pdf-knowledge", "inbox"]);
  for (const defaultBusinessLanguage of ["zh", "en", "id", "th", "vi"]) assert.equal(pluginSettingsDto({ ...settings(), defaultBusinessLanguage, expectedVersion: 0 }).defaultBusinessLanguage, defaultBusinessLanguage);
});
test("display names count Unicode characters and reject HTML, controls, line breaks and credential shapes", () => {
  for (const value of ["门", "门".repeat(64), "A".repeat(64), "🙂".repeat(64), "A & B 贸易"]) assert.ok(validProjectDisplayName(value), value);
  for (const value of ["", " ", " A", "A ", "门".repeat(65), "🙂".repeat(65), "A\nB", "A\rB", "A\u2028B", "A\u2029B", "A\u0000B", "A\u200bB", "<b>Trade</b>", "&lt;script&gt;", "sk-example", "Bearer abc", "api_key=abc", "password=x", "secret://a", "eyJabcdefghijk.payload.signature"]) {
    assert.equal(validProjectDisplayName(value), false, JSON.stringify(value));
    assert.throws(() => pluginSettingsDto({ ...settings(), projectDisplayName: value, expectedVersion: 0 }), BadRequestException);
  }
});
test("unknown keys, scope, identities, private options and values are rejected before any owner call", async () => {
  const f = fixture(), base = { ...settings(), expectedVersion: 0 };
  for (const key of ["projectId", "projectCode", "organizationId", "workspaceId", "pluginCode", "environment", "jwt", "cookie", "secretRef", "modelKey", "cost", "permissions", "lifecycle", "canChangeLifecycle", "publishReviewRules"]) {
    await assert.rejects(f.service.save(request(), { ...base, [key]: "unexpected" }), BadRequestException);
  }
  for (const value of [null, [], {}, { ...base, defaultBusinessLanguage: "fr" }, { ...base, hiddenClientModules: ["account"] },
    { ...base, hiddenClientModules: ["personal-settings"] }, { ...base, hiddenClientModules: ["unknown"] }, { ...base, hiddenClientModules: [null] },
    { ...base, hiddenClientModules: "inbox" }, { ...base, hiddenClientModules: Array(129).fill("inbox") },
    ...[-1, 2147483647, 0.5, "0", null, true, NaN, Infinity].map(expectedVersion => ({ ...base, expectedVersion })),
    Object.assign(Object.create({ inherited: true }), base), { ...base, [Symbol("unknown")]: true },
    JSON.parse('{"projectDisplayName":"A","defaultBusinessLanguage":"zh","hiddenClientModules":[],"expectedVersion":0,"__proto__":{}}')]) {
    await assert.rejects(f.service.save(request(), value), BadRequestException);
  }
  for (const query of [{ projectId: "other" }, { version: "1" }, [], null]) {
    await assert.rejects(f.service.read(request(), query), BadRequestException);
    await assert.rejects(f.service.save(request(), base, query), BadRequestException);
  }
  assert.equal(f.calls.length, 0);
});
test("first save, refresh and relogin re-read forward the original AdminRequest and preserve persisted values/version/audit", async () => {
  const f = fixture(), firstRequest = request(), reloginRequest = request("B");
  const defaults = await f.service.read(firstRequest);
  assert.deepEqual(defaults.settings, { projectDisplayName: "真实项目名称", defaultBusinessLanguage: "zh", hiddenClientModules: [] });
  assert.equal(defaults.version, 0); assert.equal(defaults.updatedAt, null); assert.equal(defaults.auditLogId, null);
  const saved = await f.service.save(firstRequest, { ...settings(), defaultBusinessLanguage: "vi", hiddenClientModules: ["trade-news"], expectedVersion: 0 });
  assert.equal(saved.version, 1); assert.equal(saved.source, "saved"); assert.equal(saved.updatedAt, "2026-11-30T00:00:00.000Z");
  assert.equal(saved.lifecycle.updatedAt, "2026-11-30T00:00:00.000Z"); assert.equal(saved.auditLogId, "audit-1"); assert.equal(saved.canChangeLifecycle, false);
  assert.deepEqual(await f.service.read(firstRequest), saved); assert.deepEqual(await f.service.read(reloginRequest), saved);
  assert.equal(f.calls[0].request, firstRequest); assert.equal(f.calls[1].request, firstRequest); assert.equal(f.calls[3].request, reloginRequest);
  assert.deepEqual(Object.keys(f.calls[1].input!).sort(), ["configValue", "expectedVersion"]);
  assert.equal(PLUGIN_SETTINGS_CONFIG_KEY, "itrade.portal.settings");
});
test("subsequent saves use CAS and stale saves retain owner 409 without retrying or merging", async () => {
  const f = fixture();
  await f.service.save(request(), { ...settings(), expectedVersion: 0 });
  await assert.rejects(f.service.save(request(), { ...settings(), projectDisplayName: "过期草稿", expectedVersion: 0 }), ConflictException);
  assert.equal((await f.service.read(request())).settings.projectDisplayName, settings().projectDisplayName);
  assert.equal((await f.service.save(request(), { ...settings(), projectDisplayName: "新版", expectedVersion: 1 })).version, 2);
});
test("missing/mismatched SysUser session rejects before owner; each owner rejection propagates without a success fallback", async () => {
  const f = fixture();
  for (const r of [{}, { user: { id: "sys-A" } }, { user: { id: "sys-A" }, adminSession: { sub: "sys-B" } }]) {
    await assert.rejects(f.service.read(r as AdminRequest), UnauthorizedException);
    await assert.rejects(f.service.save(r as AdminRequest, { ...settings(), expectedVersion: 0 }), UnauthorizedException);
  }
  assert.equal(f.calls.length, 0);
  for (const error of [new UnauthorizedException(), new ForbiddenException(), new BadRequestException(), new ConflictException(), new ServiceUnavailableException()]) {
    const owner: PluginSettingsOwner = { read: async () => { throw error; }, save: async () => { throw error; } };
    const service = new PluginSettingsService(owner);
    await assert.rejects(service.read(request()), actual => actual === error);
    await assert.rejects(service.save(request(), { ...settings(), expectedVersion: 0 }), actual => actual === error);
  }
});
test("malformed stored JSON, unknown settings, missing audit/date and wrong save/version fail closed as 503", async () => {
  const valid = snapshot({ configValue: serializePluginSettings(settings()), version: 1, updatedAt: new Date(), auditLogId: "audit-A" });
  const bad = [snapshot({ version: 1 }), { ...valid, configValue: "{broken" }, { ...valid, configValue: JSON.stringify({ ...settings(), secret: "PRIVATE" }) },
    { ...valid, updatedAt: null }, { ...valid, updatedAt: "invalid" }, { ...valid, auditLogId: null }, { ...valid, auditLogId: "PRIVATE\n" },
    { ...valid, canEdit: "yes" }, { ...valid, lifecycle: { status: "unknown", version: null, updatedAt: null } }];
  for (const value of bad) {
    const service = new PluginSettingsService({ read: async () => value as PluginSettingsOwnerSnapshot, save: async () => value as PluginSettingsOwnerSnapshot });
    await assert.rejects(service.read(request()), ServiceUnavailableException);
  }
  const service = new PluginSettingsService({ read: async () => valid, save: async () => valid });
  await assert.rejects(service.save(request(), { ...settings(), expectedVersion: 1 }), ServiceUnavailableException);
  await assert.rejects(service.save(request(), { ...settings(), projectDisplayName: "不一致", expectedVersion: 0 }), ServiceUnavailableException);
});
test("explicit response projection strips non-whitelisted owner fields; client validates canonical ISO/null and read-only lifecycle", async () => {
  const ownerSnapshot = { ...snapshot(), private: "PRIVATE", lifecycle: { ...snapshot().lifecycle, private: "PRIVATE" } };
  const service = new PluginSettingsService({ read: async () => ownerSnapshot, save: async () => ownerSnapshot });
  const result = await service.read(request());
  assert.equal(JSON.stringify(result).includes("PRIVATE"), false); assert.equal(Object.hasOwn(result, "success"), false);
  assert.deepEqual(parsePluginSettingsSnapshot(JSON.parse(JSON.stringify(result))), result);
  for (const patch of [{ secret: "PRIVATE" }, { canChangeLifecycle: true }, { source: "saved" }, { updatedAt: "2026-11-30" },
    { lifecycle: { status: { toString: () => "enabled" }, version: null, updatedAt: null } }]) assert.throws(() => parsePluginSettingsSnapshot({ ...result, ...patch }));
  assert.throws(() => parsePluginSettings({ ...settings(), private: "PRIVATE" }));
});
test("controller is an original-admin-protected GET/PUT candidate with the original permission, lifecycle guard and no-store", () => {
  const c = PluginSettingsController;
  assert.equal(Reflect.getMetadata("path", c), "admin/plugins/ai-itrade/plugin-settings");
  assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, c), [PLUGIN_SETTINGS_PERMISSION]);
  assert.equal(PLUGIN_SETTINGS_PERMISSION, "admin.config.manage");
  assert.equal(Reflect.getMetadata(PLUGIN_ROUTE_CODE, c), "ai-itrade");
  assert.deepEqual(Reflect.getMetadata("__guards__", c).map((g: { name: string }) => g.name), ["PluginEnabledGuard"]);
  assert.deepEqual(Object.getOwnPropertyNames(c.prototype).sort(), ["constructor", "read", "save"]);
  assert.equal(Reflect.getMetadata("method", c.prototype.read), 0); assert.equal(Reflect.getMetadata("method", c.prototype.save), 2);
  for (const method of [c.prototype.read, c.prototype.save]) assert.ok(Reflect.getMetadata("__headers__", method).some((h: { name: string; value: string }) => h.name === "Cache-Control" && h.value === "private, no-store"));
});
