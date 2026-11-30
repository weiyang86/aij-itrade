import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
require("reflect-metadata");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { PersonalPreferencesForm, PersonalPreferencesPanel } = require("./panel.tsx");
const { createPersonalPreferencesController } = require("./state.ts");
const { createPersonalPreferencesApi } = require("./api.ts");
const { validatePersonalPreferences, initialBusinessLanguage, applyLateBusinessLanguage } = require("./model.ts");
const { portalDictionaries, portalNavigationIds, portalText, localizePortalNavigation } = require("./dictionary.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { personalPreferencesFixture } = require("../../../../../api/src/plugins/ai-itrade/personal-preferences/test-fixture.ts");
// Actual existing envelope owner, loaded from source without modifying/building a shared package.
const { createSuccessEnvelope, isSuccessEnvelope } = await import("../../../../../../packages/contracts/src/index.ts");

const identity = { projectId: "project-A", memberId: "member-A", sessionKey: "opaque-ui-session-A" };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(options = {}) {
  const server = personalPreferencesFixture(), calls = [], wire = [];
  const request = async (path, init) => {
    calls.push({ path, ...init });
    try {
      // Exercise actual Service -> repository -> serializer -> existing envelope -> JSON -> SDK validator.
      const data = init.method === "PUT" ? await server.service.save(server.request, JSON.parse(init.body)) : await server.service.read(server.request);
      const json = JSON.stringify(createSuccessEnvelope(data)); wire.push(json);
      const envelope = JSON.parse(json); assert.equal(isSuccessEnvelope(envelope), true); return envelope.data;
    } catch (error) { throw { status: typeof error?.getStatus === "function" ? error.getStatus() : 503 }; }
  };
  const fence = new SideEffectFence(); fence.activate();
  const api = createPersonalPreferencesApi(request, identity, fence);
  const applied = [], controller = createPersonalPreferencesController({ api, identity, onApplied: value => applied.push(value), ...options });
  return { server, calls, wire, fence, api, applied, controller };
}
const html = (state, locale = "zh", props = {}) => renderToStaticMarkup(React.createElement(PersonalPreferencesForm, {
  state, locale, onChange() {}, onSave() {}, onRetry() {}, onReadLatest() {}, onUseLatest() {}, onKeepDraft() {}, ...props,
}));

test("actual service JSON default/save/re-read validates with exact ISO and SDK CAS body", async () => {
  const f = fixture(), c = f.controller;
  await c.start(); assert.equal(c.getSnapshot().data.source, "project-default");
  assert.equal(c.getSnapshot().draft.uiLocale, "zh"); assert.equal(c.getSnapshot().draft.defaultBusinessLanguage, "id");
  c.change({ uiLocale: "en", defaultBusinessLanguage: "vi" }); await c.save();
  assert.equal(c.getSnapshot().phase, "saved"); assert.equal(c.getSnapshot().data.revision, 1);
  assert.deepEqual(JSON.parse(f.calls[1].body), { uiLocale: "en", defaultBusinessLanguage: "vi", expectedRevision: 0 });
  assert.ok(f.calls.every(call => call.path === "/client/plugins/ai-itrade/personal-preferences" && call.cache === "no-store" && call.signal instanceof AbortSignal));
  assert.equal(f.calls[1].workspaceId, undefined); assert.equal(f.calls[1].credentials, undefined);
  const next = fixture(); // A fresh controller over the persisted service restores without browser storage.
  next.controller.dispose();
  const restored = createPersonalPreferencesController({ api: f.api, identity }); await restored.start();
  assert.equal(restored.getSnapshot().data.uiLocale, "en"); assert.equal(restored.getSnapshot().data.defaultBusinessLanguage, "vi");
  assert.match(f.wire[1], /"updatedAt":"2026-11-30T12:00:00.000Z"/);
});

test("409 keeps both inputs and original CAS until an explicit latest-version choice", async () => {
  const f = fixture(), c = f.controller; await c.start();
  c.change({ uiLocale: "th", defaultBusinessLanguage: "vi" });
  await f.server.service.save(f.server.request, { expectedRevision: 0, uiLocale: "en", defaultBusinessLanguage: "id" });
  await c.save(); assert.equal(c.getSnapshot().phase, "conflict");
  assert.deepEqual(c.getSnapshot().draft, { uiLocale: "th", defaultBusinessLanguage: "vi" }); assert.equal(c.getSnapshot().data.revision, 0);
  await c.save(); assert.equal(f.calls.length, 2); // Never silently retries with a new revision.
  await c.readLatest(); assert.equal(c.getSnapshot().latest.revision, 1);
  assert.equal(c.getSnapshot().data.revision, 0); assert.equal(c.getSnapshot().draft.uiLocale, "th");
  c.keepDraftOnLatest(); assert.equal(c.getSnapshot().data.revision, 1); await c.save();
  assert.equal(c.getSnapshot().data.revision, 2); assert.equal(c.getSnapshot().data.uiLocale, "th");
  assert.equal(JSON.parse(f.calls.at(-1).body).expectedRevision, 1);
});

test("explicit use-latest replaces retained inputs, while failed save keeps drafts and can retry", async () => {
  const f = fixture(), c = f.controller; await c.start(); c.change({ uiLocale: "vi" });
  f.server.failAudit(); await c.save();
  assert.equal(c.getSnapshot().phase, "error"); assert.equal(c.getSnapshot().draft.uiLocale, "vi"); assert.equal(f.server.rows.length, 0);
  f.server.failAudit(false); await f.server.service.save(f.server.request, { expectedRevision: 0, uiLocale: "en", defaultBusinessLanguage: "th" });
  await c.save(); await c.readLatest(); c.useLatest();
  assert.equal(c.getSnapshot().draft.uiLocale, "en"); assert.equal(c.getSnapshot().draft.defaultBusinessLanguage, "th");
  assert.equal(c.getSnapshot().phase, "ready");
});

test("late load/save/denial after identity disposal cannot publish or clear a new account", async () => {
  const f = fixture(), wait = deferred(); let denied = 0;
  const oldApi = createPersonalPreferencesApi(() => wait.promise, identity, f.fence, () => denied++);
  const old = createPersonalPreferencesController({ api: oldApi, identity });
  const loading = old.start(); old.dispose();
  assert.equal(old.getSnapshot().data, null); assert.equal(old.getSnapshot().draft, null);
  f.fence.invalidate(); f.fence.activate();
  wait.reject({ status: 401 }); await loading; assert.equal(denied, 0); assert.doesNotThrow(() => f.fence.begin());
  assert.equal(old.getSnapshot().data, null);
  await f.controller.start(); f.controller.change({ uiLocale: "vi" });
  const saving = f.controller.save(); f.controller.dispose(); await saving;
  assert.equal(f.controller.getSnapshot().data, null); assert.equal(f.controller.getSnapshot().draft, null);
});

test("final UI sink rechecks host fence; an already resolved old response cannot apply", async () => {
  const f = fixture();
  const value = await f.api.read(); f.fence.invalidate(); f.fence.activate();
  assert.throws(() => f.api.deliver(value, () => assert.fail("stale response applied")), error => error.code === "UI_RESPONSE_STALE");
  const wait = deferred(), api = createPersonalPreferencesApi(() => wait.promise, identity, f.fence);
  const controller = createPersonalPreferencesController({ api, identity }); const reading = controller.start();
  f.fence.invalidate(); f.fence.activate(); wait.resolve(value); await reading;
  assert.equal(controller.getSnapshot().data, null); assert.equal(controller.getSnapshot().draft, null);
});

test("current anonymous rejection clears known data and drafts immediately", async () => {
  const f = fixture(), c = f.controller; await c.start(); c.change({ uiLocale: "th" });
  delete f.server.request.clientClaims; await c.save();
  assert.equal(c.getSnapshot().phase, "denied"); assert.equal(c.getSnapshot().data, null); assert.equal(c.getSnapshot().draft, null);
  const fence = new SideEffectFence(); fence.activate();
  const api = createPersonalPreferencesApi(async () => { throw { status: 401 }; }, identity, fence, () => { throw new Error("Host callback failure"); });
  await assert.rejects(api.read(), error => error.status === 401);
});

test("SDK rejects caller authority and malformed/wrong-user wire, without storage or token handling", async () => {
  const f = fixture();
  await assert.rejects(f.api.save({ expectedRevision: 0, uiLocale: "en", defaultBusinessLanguage: "th", memberId: "member-B" }), error => error.status === 400);
  assert.equal(f.calls.length, 0);
  const data = await f.server.service.read(f.server.request);
  for (const patch of [{ memberId: "member-B" }, { projectId: "project-B" }, { source: "other" }, { uiLocale: "zh-CN" },
    { revision: 1 }, { updatedAt: new Date() }, { source: "personal", revision: 2, updatedAt: "2026-11-30" }, { secret: "unexpected" }]) {
    assert.throws(() => validatePersonalPreferences(JSON.parse(JSON.stringify({ ...data, ...patch })), identity));
  }
  for (const file of ["api.ts", "state.ts", "panel.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /localStorage|sessionStorage|document\.cookie|password|Authorization/);
  }
});

test("late personal defaults honor edited drafts and saved tasks, then personal/project/zh priority", async () => {
  const f = fixture(); await f.server.service.save(f.server.request, { expectedRevision: 0, uiLocale: "en", defaultBusinessLanguage: "vi" });
  const preferences = await f.server.service.read(f.server.request);
  assert.deepEqual(initialBusinessLanguage({ preferences, projectDefault: "id" }), { value: "vi", source: "personal" });
  assert.deepEqual(initialBusinessLanguage({ projectDefault: "th" }), { value: "th", source: "project-default" });
  assert.equal(initialBusinessLanguage({ projectDefault: "fr" }).value, "zh");
  for (const current of [{ value: "en", source: "user" }, { value: "th", source: "saved-task" }]) {
    assert.equal(applyLateBusinessLanguage(current, preferences, "id"), current);
  }
  assert.equal(initialBusinessLanguage({ savedTaskLanguage: "th", changedDraftLanguage: "en", preferences }).value, "en");
});

test("five dictionaries have one complete keyset and localize every current server navigation ID", () => {
  const expected = Object.keys(portalDictionaries.zh).sort();
  const serverSource = readFileSync(new URL("../../../../../api/src/plugins/ai-itrade/enterprise-service.ts", import.meta.url), "utf8");
  const serverIds = [...serverSource.matchAll(/navigationItems\.push\(\{ id: "([^"]+)"/g)].map(match => match[1]);
  for (const navId of serverIds) assert.ok(portalNavigationIds.includes(navId), navId);
  for (const [locale, dictionary] of Object.entries(portalDictionaries)) {
    assert.deepEqual(Object.keys(dictionary).sort(), expected);
    for (const key of expected) assert.ok(portalText(locale, key).trim());
    const navigation = portalNavigationIds.map(id => ({ id, label: "server", permission: "original.permission", href: "/original" }));
    const result = localizePortalNavigation(navigation, locale);
    assert.equal(result.length, navigation.length);
    result.forEach((item, index) => { assert.equal(item.id, navigation[index].id); assert.equal(item.permission, "original.permission"); assert.equal(item.href, "/original"); assert.notEqual(item.label, "server"); });
  }
  assert.equal(portalText("fr", "preferences.title"), portalDictionaries.zh["preferences.title"]);
  assert.equal(portalText("en", "missing.key"), "missing.key"); assert.equal(portalText("en", "__proto__"), "__proto__");
  assert.equal(portalText("en", "shell.notificationCount", { count: 8 }), "8 notifications");
  const unknown = { id: "unknown", label: "<img src=x onerror=alert(1)>", permission: "p", href: "/safe" };
  assert.deepEqual(localizePortalNavigation([unknown], "en")[0], unknown);
});

test("controlled form covers loading/empty failures/read-only/conflict and safe text in every locale", async () => {
  const f = fixture();
  assert.match(html(f.controller.getSnapshot()), /aria-busy="true"/); assert.match(html(f.controller.getSnapshot()), /fieldset disabled/);
  await f.controller.start();
  for (const locale of Object.keys(portalDictionaries)) {
    const markup = html(f.controller.getSnapshot(), locale);
    assert.match(markup, /Bahasa Indonesia/); assert.match(markup, /Tiếng Việt/); assert.match(markup, /<label for=/);
    assert.equal((markup.match(/<select/g) ?? []).length, 2);
  }
  assert.match(html(f.controller.getSnapshot(), "en", { writable: false }), /fieldset disabled/);
  const readOnly = fixture({ writable: false }); await readOnly.controller.start(); readOnly.controller.change({ uiLocale: "th" }); await readOnly.controller.save();
  assert.equal(readOnly.calls.length, 1);
  assert.match(html({ phase: "error", data: null, draft: null, latest: null, error: "unavailable" }), /role="alert"/);
  assert.match(html({ phase: "error", data: null, draft: null, latest: null, error: "unavailable" }), /重新读取/);
  assert.match(renderToStaticMarkup(React.createElement(PersonalPreferencesPanel, { api: f.api, identity: null, locale: "en" })), /No company selection/);
  const source = readFileSync(new URL("styles.module.css", import.meta.url), "utf8");
  assert.match(source, /focus-visible/); assert.match(source, /max-width: 600px/);
});
