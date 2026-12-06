import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { MarketingCollaborationPanel, MarketingCollaborationView } = require("./panel.tsx");
const { createMarketingCollaborationController } = require("./state.ts");
const { createMarketingCollaborationApi } = require("./api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const revision = "a".repeat(64), changedRevision = "b".repeat(64);
const stamp = "2026-11-30T00:00:00.000Z";
const member = (memberId = "member-B") => ({ memberId, displayName: "协作成员 <script>" });
const assignee = (memberId = "member-B", available = true) => ({ memberId, displayName: available ? "协作成员 <script>" : null, available, createdAt: stamp });
const snapshot = (patch = {}) => ({ recordId: "record-A", enterpriseId: "enterprise-A", revision,
  task: { title: "合成任务 <img src=x onerror=alert(1)>", revision: 3 }, assignees: [], changed: false, ...patch });
const members = (items = [member()]) => ({ recordId: "record-A", enterpriseId: "enterprise-A", members: items });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, patch = {}) {
  const calls = [];
  const methods = { read: async () => snapshot(), members: async () => members(),
    assign: async (_r, m) => snapshot({ revision: changedRevision, assignees: [assignee(m)], changed: true }),
    revoke: async () => snapshot({ revision: changedRevision, changed: true }), ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, (...args) => { calls.push({ name, args }); return method(...args); }]));
  const props = { api, enterprise: { id: "enterprise-A", name: "授权企业甲", synthetic: true }, memberId: "manager-A", sessionKey: "session-A",
    task: { recordId: "record-A" }, permissions: { view: true, operate: true, assign: true }, ...patch };
  const controller = createMarketingCollaborationController({ api, enterpriseId: props.enterprise?.id ?? "", recordId: props.task?.recordId ?? "",
    memberId: props.memberId, permissions: props.permissions });
  return { api, calls, props, controller };
}
const html = f => renderToStaticMarkup(React.createElement(MarketingCollaborationView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }));

test("adapter freezes all four C1 routes, PUT/DELETE bodies, abort signals and private cache", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const client = async (path, init) => { calls.push({ path, init }); return {}; };
  const api = createMarketingCollaborationApi(client, fence), abort = new AbortController(), body = { enterpriseId: "enterprise-A", expectedRevision: revision };
  await api.read("enterprise-A", "record-A", abort.signal);
  await api.members("enterprise-A", "record-A", abort.signal);
  await api.assign("record-A", "member-B", body, abort.signal);
  await api.revoke("record-A", "member-B", body, abort.signal);
  const base = "/client/plugins/ai-itrade/marketing-tasks/record-A/collaboration";
  assert.deepEqual(calls.map(c => c.path), [base + "?enterpriseId=enterprise-A", base + "/members?enterpriseId=enterprise-A", base + "/members/member-B", base + "/members/member-B"]);
  assert.deepEqual(calls.map(c => c.init.method), [undefined, undefined, "PUT", "DELETE"]);
  for (const call of calls) { assert.equal(call.init.cache, "no-store"); assert.equal(call.init.signal, abort.signal); }
  assert.deepEqual(JSON.parse(calls[2].init.body), body); assert.deepEqual(JSON.parse(calls[3].init.body), body);
});

test("original SideEffectFence discards late success and late 403 without revoking the new identity", async () => {
  for (const reject of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createMarketingCollaborationApi(() => wait.promise, fence, () => denied++);
    const pending = api.read("enterprise-A", "record-A");
    fence.invalidate(); fence.activate();
    if (reject) wait.reject({ status: 403 }); else wait.resolve(snapshot());
    await assert.rejects(pending, { name: "AbortError", code: "UI_RESPONSE_STALE" });
    assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  await assert.rejects(createMarketingCollaborationApi(async () => { throw { status: 403 }; }, fence, () => denied++).members("enterprise-A", "record-A"));
  assert.equal(denied, 1); assert.throws(() => fence.begin());
});

test("current snapshot and candidate list load together; safe text and precise derived-scope disclosure", async () => {
  const f = fixture(); await f.controller.start();
  assert.deepEqual(f.calls.map(c => c.name), ["read", "members"]);
  assert.equal(f.controller.getSnapshot().loaded, true);
  const markup = html(f);
  assert.ok(markup.includes("派生活动、线索")); assert.ok(markup.includes("不附送操作、审核或导出权限"));
  assert.ok(markup.includes("每次读取、操作和下载都会重新核验"));
  assert.ok(markup.includes("&lt;img")); assert.ok(!markup.includes("<img src=x"));
  assert.ok(markup.includes("&lt;script&gt;"));
  assert.ok(markup.includes('aria-label="营销任务协作分派"'));
  assert.ok(markup.includes('for="collaboration-member-record-A"')); assert.ok(markup.includes('id="collaboration-member-record-A"'));
  assert.ok(markup.includes("暂无协作分派"));
});

test("assign uses exact server set revision and duplicate calls cannot send a second write", async () => {
  const wait = deferred(), f = fixture({ assign: () => wait.promise }); await f.controller.start();
  f.controller.select("member-B");
  const work = f.controller.assign(); await f.controller.assign();
  assert.equal(f.calls.filter(c => c.name === "assign").length, 1);
  const call = f.calls.find(c => c.name === "assign");
  assert.deepEqual(call.args.slice(0, 3), ["record-A", "member-B", { enterpriseId: "enterprise-A", expectedRevision: revision }]);
  wait.resolve(snapshot({ revision: changedRevision, assignees: [assignee()], changed: true })); await work;
  assert.equal(f.controller.getSnapshot().snapshot.revision, changedRevision);
  assert.match(f.controller.getSnapshot().notice, /已分派/);
  await f.controller.assign(); assert.equal(f.calls.filter(c => c.name === "assign").length, 1);
});

test("409 retains selection, fences further mutations and requires explicit reread before the next CAS", async () => {
  let conflict = true;
  const f = fixture({ assign: async () => { if (conflict) throw { status: 409 }; return snapshot({ revision: changedRevision, assignees: [assignee()], changed: true }); } });
  await f.controller.start(); f.controller.select("member-B"); await f.controller.assign();
  assert.equal(f.controller.getSnapshot().selectedMemberId, "member-B"); assert.equal(f.controller.getSnapshot().conflict, true);
  await f.controller.assign(); assert.equal(f.calls.filter(c => c.name === "assign").length, 1);
  conflict = false; await f.controller.refresh(); assert.equal(f.controller.getSnapshot().selectedMemberId, "member-B");
  await f.controller.assign(); assert.equal(f.calls.filter(c => c.name === "assign").length, 2);
});

test("uncertain modification preserves exact retry request and converges on server idempotent unchanged response", async () => {
  let first = true, failRead = false;
  const f = fixture({ read: async () => { if (failRead) throw { status: 503 }; return snapshot(); },
    assign: async () => { if (first) { first = false; throw { status: 503 }; } return snapshot({ revision: changedRevision, assignees: [assignee()], changed: false }); } });
  await f.controller.start(); f.controller.select("member-B"); await f.controller.assign();
  assert.equal(f.controller.getSnapshot().uncertain, true); f.controller.select("member-C");
  assert.equal(f.controller.getSnapshot().selectedMemberId, "member-B");
  failRead = true; await f.controller.refresh(); assert.equal(f.controller.getSnapshot().uncertain, true);
  await f.controller.retry();
  const writes = f.calls.filter(c => c.name === "assign"); assert.deepEqual(writes[0].args.slice(0, 3), writes[1].args.slice(0, 3));
  assert.equal(f.controller.getSnapshot().uncertain, false); assert.match(f.controller.getSnapshot().notice, /无需重复修改/);
});

test("unavailable legacy assignments disclose no names and remain individually revocable", async () => {
  const f = fixture({ read: async () => snapshot({ assignees: [assignee("retired-member", false)] }) });
  await f.controller.start(); const markup = html(f);
  assert.ok(markup.includes("当前不可用成员")); assert.ok(markup.includes("retired-member"));
  assert.ok(markup.includes("撤销分派")); await f.controller.revoke("retired-member");
  assert.deepEqual(f.calls.find(c => c.name === "revoke").args.slice(0, 3), ["record-A", "retired-member", { enterpriseId: "enterprise-A", expectedRevision: revision }]);
  assert.match(f.controller.getSnapshot().notice, /已撤销/); assert.deepEqual(f.controller.getSnapshot().snapshot.assignees, []);
});

test("401/403/404 clear all protected data and selection, prohibit retries until host reauthorization", async () => {
  for (const status of [401, 403, 404]) {
    const f = fixture({ assign: async () => { throw { status }; } });
    await f.controller.start(); f.controller.select("member-B"); await f.controller.assign();
    const s = f.controller.getSnapshot(); assert.equal(s.snapshot, null); assert.deepEqual(s.members, []);
    assert.equal(s.selectedMemberId, ""); assert.equal(s.denied, true);
    assert.ok(!html(f).includes("合成任务")); const before = f.calls.length;
    await f.controller.refresh(); await f.controller.retry(); assert.equal(f.calls.length, before);
  }
});

test("missing privilege/scope and self selection cannot invoke API; invalid foreign responses never display", async () => {
  for (const field of ["view", "operate", "assign"]) {
    const f = fixture({}, { permissions: { view: true, operate: true, assign: true, [field]: false } });
    await f.controller.start(); f.controller.select("member-B"); await f.controller.assign(); assert.equal(f.calls.length, 0);
    assert.ok(!renderToStaticMarkup(React.createElement(MarketingCollaborationPanel, f.props)).includes("合成任务"));
  }
  for (const patch of [{ enterprise: null }, { task: null }, { task: { recordId: "bad/path" } }, { sessionKey: "" }]) {
    const f = fixture({}, patch); assert.ok(!renderToStaticMarkup(React.createElement(MarketingCollaborationPanel, f.props)).includes("合成任务"));
  }
  const foreign = fixture({ read: async () => snapshot({ enterpriseId: "enterprise-B", task: { title: "FOREIGN SECRET", revision: 1 } }) });
  await foreign.controller.start(); assert.equal(foreign.controller.getSnapshot().snapshot, null); assert.ok(!html(foreign).includes("FOREIGN SECRET"));
  const self = fixture({ members: async () => members([member("manager-A")]) });
  await self.controller.start(); assert.equal(self.controller.getSnapshot().loaded, false);
  self.controller.select("manager-A"); await self.controller.assign(); assert.equal(self.calls.filter(c => c.name === "assign").length, 0);
});

test("identity, enterprise, parent and permission changes produce fresh state; disposed late responses stay discarded", async () => {
  const wait = deferred(), f = fixture({ read: () => wait.promise });
  const loading = f.controller.start(); f.controller.dispose();
  assert.equal(f.calls[0].args[2].aborted, true);
  wait.resolve(snapshot()); await loading;
  assert.equal(f.calls.length, 1, "disposed sequential reads must not start another request");
  assert.equal(f.controller.getSnapshot().snapshot, null); assert.deepEqual(f.controller.getSnapshot().members, []);
  const key = captureRender(MarketingCollaborationPanel, f.props).key;
  for (const patch of [{ sessionKey: "session-B" }, { memberId: "manager-B" }, { task: { recordId: "record-B" } },
    { enterprise: { ...f.props.enterprise, id: "enterprise-B" } }]) assert.notEqual(captureRender(MarketingCollaborationPanel, { ...f.props, ...patch }).key, key);
  const next = fixture(); await next.controller.start(); assert.equal(next.controller.getSnapshot().selectedMemberId, "");
  const strict = fixture(); const first = strict.controller.start(); strict.controller.dispose(); const second = strict.controller.start();
  await Promise.all([first, second]); assert.equal(strict.controller.getSnapshot().loaded, true);
});
