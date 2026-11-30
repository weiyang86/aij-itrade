import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// Render the actual migrated Foundation heading, without a package/full application build.
const source = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8");
const ui = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(source, { compilerOptions: { module: 1 } }).outputText)(require, ui, ui.exports);
const Module = require("node:module"), originalLoad = Module._load;
let PluginSettings, PluginSettingsView;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? ui.exports : originalLoad.call(this, name, ...args); };
  ({ PluginSettings, PluginSettingsView } = require("./plugin-settings.tsx"));
} finally { Module._load = originalLoad; }
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const contract = require("./contract.ts");
const { createPluginSettingsApi, PLUGIN_SETTINGS_API_PATH } = require("./api.ts");
const { createPluginSettingsStore } = require("./state.ts");
const defaults = () => ({ projectDisplayName: "真实项目默认名", defaultBusinessLanguage: "zh", hiddenClientModules: [] });
const wire = (settings = defaults(), version = 0, extra = {}) => ({ settings, version, source: version ? "saved" : "default",
  updatedAt: version ? "2026-11-30T00:00:00.000Z" : null, auditLogId: version ? `audit-${version}` : null,
  canEdit: true, canChangeLifecycle: false, lifecycle: { status: "enabled", version: "0.1.0", updatedAt: "2026-11-30T00:00:00.000Z" }, ...extra });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const apiFixture = () => {
  let persisted = wire(); const calls = [];
  const api = {
    async read() { calls.push({ kind: "read" }); return persisted; },
    async save({ expectedVersion, ...settings }) {
      calls.push({ kind: "save", expectedVersion, settings });
      if (expectedVersion !== persisted.version) throw { status: 409 };
      persisted = wire(settings, expectedVersion + 1); return persisted;
    },
  };
  return { api, calls, store: createPluginSettingsStore(api, true), set: value => { persisted = value; } };
};

test("SDK delegates original request/CSRF/envelope ownership, validates exact wire data and shares the actual API serializer contract", async () => {
  const apiContract = require("../../../../../../../api/src/plugins/ai-itrade/plugin-settings/contract.ts");
  const { pluginSettingsDto } = require("../../../../../../../api/src/plugins/ai-itrade/plugin-settings/dto.ts");
  assert.equal(contract.parsePluginSettings, apiContract.parsePluginSettings);
  const input = pluginSettingsDto({ ...defaults(), defaultBusinessLanguage: "id", hiddenClientModules: ["inbox", "inbox"], expectedVersion: 0 });
  const { expectedVersion, ...value } = input;
  const saved = wire(apiContract.deserializePluginSettings(apiContract.serializePluginSettings(value)), expectedVersion + 1);
  const calls = [], sdk = createPluginSettingsApi(async (...args) => { calls.push(args); return JSON.parse(JSON.stringify(saved)); });
  assert.deepEqual(await sdk.read(), saved); assert.deepEqual(await sdk.save(input), saved);
  assert.equal(PLUGIN_SETTINGS_API_PATH, "/admin/plugins/ai-itrade/plugin-settings");
  assert.deepEqual(calls[0], [PLUGIN_SETTINGS_API_PATH]);
  assert.deepEqual(calls[1], [PLUGIN_SETTINGS_API_PATH, "PUT", input]);
  await assert.rejects(sdk.save({ ...input, projectId: "other" })); assert.equal(calls.length, 2);
  await assert.rejects(createPluginSettingsApi(async () => ({ ...saved, token: "PRIVATE" })).read());
});
test("read -> edit -> save -> refresh -> new session store re-reads persisted server values and version", async () => {
  const f = apiFixture();
  assert.equal(f.store.getSnapshot().draft, null);
  await f.store.read(); assert.deepEqual(f.store.getSnapshot().draft, defaults());
  f.store.edit({ projectDisplayName: "新门户名称", defaultBusinessLanguage: "th", hiddenClientModules: ["inbox"] });
  assert.equal(f.store.getSnapshot().dirty, true);
  await f.store.save();
  assert.equal(f.calls[1].expectedVersion, 0); assert.equal(f.store.getSnapshot().snapshot.version, 1);
  assert.equal(f.store.getSnapshot().dirty, false); assert.match(f.store.getSnapshot().success, /已保存/);
  await f.store.read(); assert.equal(f.store.getSnapshot().draft.defaultBusinessLanguage, "th");
  f.store.dispose(); const relogin = createPluginSettingsStore(f.api, true); await relogin.read();
  assert.equal(relogin.getSnapshot().draft.projectDisplayName, "新门户名称"); assert.equal(relogin.getSnapshot().snapshot.version, 1);
  // Reauthentication belongs to the original request adapter/owner; no local storage/default masquerade.
});
test("400/401/403/503 preserve draft and never fabricate successful persistence", async () => {
  for (const status of [400, 401, 403, 503]) {
    const f = apiFixture(); await f.store.read(); f.store.edit({ projectDisplayName: `输入 ${status}` });
    f.api.save = async () => { throw { status }; };
    await f.store.save(); const state = f.store.getSnapshot();
    assert.equal(state.draft.projectDisplayName, `输入 ${status}`); assert.equal(state.snapshot.version, 0);
    assert.equal(state.dirty, true); assert.equal(state.success, ""); assert.equal(state.saving, false);
    assert.match(state.error, new RegExp(String(status))); assert.equal(state.accessRejected, [401, 403].includes(status));
  }
});
test("409 fetches latest version without replacing input, blocks blind retry, and explicit review retries with latest CAS", async () => {
  const f = apiFixture(); await f.store.read(); f.store.edit({ projectDisplayName: "我的输入" });
  f.set(wire({ ...defaults(), projectDisplayName: "其他管理员保存" }, 1));
  await f.store.save();
  assert.equal(f.store.getSnapshot().conflict, true); assert.equal(f.store.getSnapshot().conflictVersionReady, true);
  assert.equal(f.store.getSnapshot().draft.projectDisplayName, "我的输入"); assert.equal(f.store.getSnapshot().snapshot.settings.projectDisplayName, "其他管理员保存");
  const count = f.calls.length; await f.store.save(); assert.equal(f.calls.length, count);
  f.store.acceptLatest(); await f.store.save();
  assert.equal(f.calls.at(-1).expectedVersion, 1); assert.equal(f.store.getSnapshot().snapshot.version, 2);
  assert.equal(f.store.getSnapshot().draft.projectDisplayName, "我的输入");
});
test("409 with failed latest-read cannot acknowledge or restore stale values; reread retains draft and requires review", async () => {
  const f = apiFixture(); await f.store.read(); f.store.edit({ projectDisplayName: "保留的输入" });
  const original = f.api.read;
  f.api.save = async () => { throw { status: 409 }; }; f.api.read = async () => { throw { status: 503 }; };
  await f.store.save(); f.store.acceptLatest(); f.store.restoreSaved();
  assert.equal(f.store.getSnapshot().conflict, true); assert.equal(f.store.getSnapshot().conflictVersionReady, false);
  assert.equal(f.store.getSnapshot().draft.projectDisplayName, "保留的输入");
  f.api.read = original; await f.store.read();
  assert.equal(f.store.getSnapshot().conflictVersionReady, true); assert.equal(f.store.getSnapshot().conflict, true);
  assert.equal(f.store.getSnapshot().draft.projectDisplayName, "保留的输入");
});
test("manual refresh keeps dirty input and exposes a concurrent version change for review", async () => {
  const f = apiFixture(); await f.store.read(); f.store.edit({ projectDisplayName: "未保存" });
  f.set(wire({ ...defaults(), defaultBusinessLanguage: "en" }, 1)); await f.store.read();
  assert.equal(f.store.getSnapshot().conflict, true); assert.equal(f.store.getSnapshot().draft.projectDisplayName, "未保存");
  f.store.restoreSaved(); assert.equal(f.store.getSnapshot().draft.defaultBusinessLanguage, "en"); assert.equal(f.store.getSnapshot().dirty, false);
});
test("initial loading/failure/malformed responses expose no invented defaults and unavailable/denied API never runs", async () => {
  const pending = deferred(), store = createPluginSettingsStore({ read: () => pending.promise, save: async () => wire() }, true);
  const reading = store.read(); assert.equal(store.getSnapshot().loading, true); assert.equal(store.getSnapshot().draft, null);
  pending.reject({ status: 503 }); await reading;
  assert.equal(store.getSnapshot().loading, false); assert.equal(store.getSnapshot().snapshot, null); assert.match(store.getSnapshot().error, /503/);
  for (const data of [null, [], { ...wire(), canChangeLifecycle: true }, { ...wire(), settings: { ...defaults(), private: "PRIVATE" } }]) {
    const invalid = createPluginSettingsStore({ read: async () => data, save: async () => data }, true); await invalid.read();
    assert.equal(invalid.getSnapshot().draft, null); assert.match(invalid.getSnapshot().error, /503/);
  }
  let calls = 0; const api = { read: async () => { calls++; return wire(); }, save: async () => { calls++; return wire(); } };
  for (const s of [createPluginSettingsStore(undefined, true), createPluginSettingsStore(api, false)]) { await s.read(); await s.save(); assert.equal(s.getSnapshot().draft, null); }
  assert.equal(calls, 0);
});
test("read-only snapshot allows viewing but blocks edit/save; invalid names never reach the API", async () => {
  const f = apiFixture(); f.set(wire(defaults(), 0, { canEdit: false })); await f.store.read();
  f.store.edit({ projectDisplayName: "不应写入" }); await f.store.save();
  assert.deepEqual(f.store.getSnapshot().draft, defaults()); assert.equal(f.calls.length, 1);
  const editable = apiFixture(); await editable.store.read(); editable.store.edit({ projectDisplayName: "<html>" });
  await editable.store.save(); assert.equal(editable.calls.length, 1); assert.equal(editable.store.getSnapshot().draft.projectDisplayName, "<html>");
  assert.match(editable.store.getSnapshot().error, /400/);
});
test("identity disposal and StrictMode reactivation drop late reads and saves; newer read supersedes older response", async () => {
  for (const operation of ["read", "save"]) {
    const f = apiFixture(), pending = deferred();
    if (operation === "save") { await f.store.read(); f.store.edit({ projectDisplayName: "旧身份输入" }); f.api.save = () => pending.promise; }
    else f.api.read = () => pending.promise;
    const task = f.store[operation](); f.store.dispose();
    pending.resolve(wire({ ...defaults(), projectDisplayName: "旧身份结果" }, operation === "save" ? 1 : 0)); await task;
    assert.equal(f.store.getSnapshot().draft, null); assert.equal(f.store.getSnapshot().success, "");
  }
  const first = deferred(), second = deferred(); let count = 0;
  const store = createPluginSettingsStore({ read: () => ++count === 1 ? first.promise : second.promise, save: async () => wire() }, true);
  const old = store.read(); store.dispose(); store.activate(); const current = store.read();
  second.resolve(wire({ ...defaults(), projectDisplayName: "新身份结果" })); await current;
  first.resolve(wire({ ...defaults(), projectDisplayName: "旧身份结果" })); await old;
  assert.equal(store.getSnapshot().draft.projectDisplayName, "新身份结果");
  const a = deferred(), b = deferred(); count = 0;
  const racing = createPluginSettingsStore({ read: () => ++count === 1 ? a.promise : b.promise, save: async () => wire() }, true);
  const older = racing.read(), newer = racing.read(); b.resolve(wire({ ...defaults(), projectDisplayName: "最新读取" })); await newer;
  a.resolve(wire()); await older; assert.equal(racing.getSnapshot().draft.projectDisplayName, "最新读取");
});
test("save locks duplicate submission/read/edit and rejects mismatched response version/value", async () => {
  const f = apiFixture(); await f.store.read(); f.store.edit({ projectDisplayName: "保存输入" });
  const pending = deferred(); let saves = 0; f.api.save = () => { saves++; return pending.promise; };
  const saving = f.store.save(); await f.store.save(); await f.store.read(); f.store.edit({ projectDisplayName: "不应替换" });
  assert.equal(saves, 1); assert.equal(f.calls.length, 1); assert.equal(f.store.getSnapshot().draft.projectDisplayName, "保存输入");
  pending.resolve(wire(defaults(), 1)); await saving; assert.match(f.store.getSnapshot().error, /503/);
  assert.equal(f.store.getSnapshot().draft.projectDisplayName, "保存输入");
});

const render = (store, enabled = true, connected = true) => renderToStaticMarkup(React.createElement(PluginSettingsView, {
  state: store.getSnapshot(), store, enabled, connected,
}));
test("actual Foundation/Ant form renders truthful empty/loading/error/read-only and lifecycle-only controls", async () => {
  const unavailable = createPluginSettingsStore(undefined, true), unconnected = render(unavailable, false, false);
  assert.match(unconnected, /接口尚未接入/); assert.match(unconnected, /配置当前不可访问/); assert.doesNotMatch(unconnected, /保存配置/);
  const blocked = render(unavailable, false, true); assert.match(blocked, /没有配置管理权限/);
  const pending = deferred(), store = createPluginSettingsStore({ read: () => pending.promise, save: async () => wire() }, true);
  const reading = store.read(); assert.match(render(store), /正在读取当前项目配置/);
  pending.reject({ status: 503 }); await reading; assert.match(render(store), /role="alert"/); assert.doesNotMatch(render(store), /value="真实项目默认名"/);
  const f = apiFixture(); f.set(wire(defaults(), 0, { canEdit: false })); await f.store.read();
  const readonly = render(f.store); assert.match(readonly, /配置为只读/); assert.match(readonly, /生命周期只读/);
  assert.match(readonly, /disabled=""[^>]*id="itrade-project-display-name"|id="itrade-project-display-name"[^>]*disabled=""/);
  assert.doesNotMatch(readonly, />启用插件<|>停用插件<|>发布插件<|<input[^>]*type="password"/);
  assert.match(renderToStaticMarkup(React.createElement(PluginSettings, { sessionKey: "sys/session/permissions", canManage: false })), /接口尚未接入/);
});
test("actual form has labelled keyboard controls, fixed safe modules, 64-character names and scoped 1440/390 layout/focus rules", async () => {
  const f = apiFixture(); f.set(wire({ ...defaults(), projectDisplayName: "长".repeat(64) }, 1)); await f.store.read();
  const html = render(f.store), css = readFileSync(new URL("./plugin-settings.module.css", import.meta.url), "utf8");
  assert.match(html, /for="itrade-project-display-name"/); assert.match(html, /for="itrade-default-business-language"/);
  assert.match(html, /aria-labelledby="itrade-hidden-modules-label"/); assert.equal((html.match(/type="checkbox"/g) ?? []).length, 13);
  assert.match(html, new RegExp(`value="${"长".repeat(64)}"`)); assert.match(html, /type="submit"/);
  assert.match(css, /\.fields[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  assert.match(css, /@media \(max-width: 720px\)/); assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /:focus-visible/); assert.match(css, /overflow-wrap: anywhere/);
  // Structural/render checks, not a claim of browser viewport or real host acceptance.
});
