import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const source = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8");
const ui = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(source, { compilerOptions: { module: 1 } }).outputText)(require, ui, ui.exports);
const Module = require("node:module"), originalLoad = Module._load;
let View, Details, Component;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? ui.exports : originalLoad.call(this, name, ...args); };
  ({ AdminAccessReviewView: View, RequestDetails: Details, AdminAccessReview: Component } = require("./admin-access-review.tsx"));
} finally { Module._load = originalLoad; }
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const C = require("./contract.ts"), { createAdminAccessReviewApi: sdk, ADMIN_ACCESS_REVIEW_PATH: base } = require("./api.ts");
const { createAdminAccessReviewStore: store, reviewDenial, failureMessage } = require("./state.ts");
const producerBytes = readFileSync(new URL("./fixtures/producer-wire-samples.json", import.meta.url));
const wire = JSON.parse(producerBytes), provenance = JSON.parse(readFileSync(new URL("./producer-provenance.json", import.meta.url)));
const copy = v => structuredClone(v), now = Date.parse("2026-11-30T15:46:00.000Z");
const e = { enterpriseId: wire.detail.enterpriseId, name: "已授权企业", workspaceId: wire.detail.workspaceId, synthetic: true };
const author = wire.detail.applicant.sysUserId, reviewer = wire.detail.decision.reviewer.sysUserId;
const pending = (patch = {}) => ({ ...copy(wire.detail), state: "pending", revision: 1, decision: null, ...patch });
const page = (items, p = 1, total = items.length) => ({ items, total, page: p, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(actor = reviewer, rights = {}) {
  let saved = pending(), key = 0; const calls = [];
  const authority = { sysUserId: actor, canRequest: true, canReview: true, ...rights };
  const api = {
    async enterprises(p) { calls.push(["enterprises", p]); return page([e], p, p === 1 ? 1 : 21); },
    async targets(id, p) { calls.push(["targets", id, p]); return page([wire.detail.target], p, p === 1 ? 1 : 21); },
    async requests(id, p) { calls.push(["requests", id, p]); return page([saved], p, p === 1 ? 1 : 21); },
    async detail(id, requestId) { calls.push(["detail", id, requestId]); return copy(saved); },
    async create(input) { calls.push(["create", copy(input)]); saved = pending({ applicant: { sysUserId: actor, displayName: "当前申请人" }, reason: input.reason }); return copy(saved); },
    async decide(id, requestId, input) {
      calls.push(["decide", id, requestId, copy(input)]);
      saved = { ...saved, state: input.decision === "approve" ? "approved" : "returned", revision: 2,
        decision: { reviewer: { sysUserId: actor, displayName: "当前复核人" }, decision: input.decision, reason: input.reason, decidedAt: new Date(now).toISOString() } };
      return copy(saved);
    },
  };
  const s = store(api, authority, { now: () => now, key: () => `action-${++key}` });
  const start = async () => { await s.directory(); await s.choose(e); };
  return { s, api, calls, authority, start, saved: () => saved, set: value => { saved = value; } };
}
const open = async f => { await f.start(); await f.s.detail(wire.detail.id); };
const draft = f => { f.s.selectTarget(wire.detail.target.sysUserId); f.s.editRequest("处理企业只读查询"); };

test("exact copied real producer DTO/projector samples and pinned provenance", () => {
  assert.equal(createHash("sha256").update(producerBytes).digest("hex"), provenance.sources[".artifacts/wire-samples.json"]);
  assert.deepEqual(C.accessRequest(wire.detail), wire.detail);
  assert.deepEqual(C.page(wire.nonemptyPage, 1, C.accessRequest), wire.nonemptyPage);
  assert.deepEqual(C.page(wire.emptyPage, 1, C.accessRequest), wire.emptyPage);
  assert.deepEqual(C.createBody(wire.createBody), wire.createBody);
  assert.deepEqual(C.decisionBody(wire.decisionBody), wire.decisionBody);
});
test("SDK exact six original request routes, query and approve/return bodies", async () => {
  const calls = [], api = sdk(async (...args) => {
    calls.push(args); const [path] = args;
    return path.includes("/enterprises?") ? page([e]) : path.includes("/targets?") ? page([wire.detail.target])
      : path.includes("/requests?") ? wire.nonemptyPage : wire.detail;
  });
  await api.enterprises(1); await api.targets(e.enterpriseId, 1); await api.requests(e.enterpriseId, 1);
  await api.detail(e.enterpriseId, wire.detail.id); await api.create(wire.createBody);
  await api.decide(e.enterpriseId, wire.detail.id, wire.decisionBody);
  const returned = { ...wire.decisionBody, decision: "return" }; await api.decide(e.enterpriseId, wire.detail.id, returned);
  assert.deepEqual(calls, [
    [`${base}/enterprises?page=1&pageSize=20`], [`${base}/targets?enterpriseId=enterprise-A&page=1&pageSize=20`],
    [`${base}/requests?enterpriseId=enterprise-A&page=1&pageSize=20`], [`${base}/requests/${wire.detail.id}?enterpriseId=enterprise-A`],
    [`${base}/requests`, "POST", wire.createBody], [`${base}/requests/${wire.detail.id}/decision?enterpriseId=enterprise-A`, "POST", wire.decisionBody],
    [`${base}/requests/${wire.detail.id}/decision?enterpriseId=enterprise-A`, "POST", returned],
  ]);
});
test("SDK propagates original AuthException/RequestFailure and ordinary cancellation unchanged", async () => {
  for (const error of [Object.assign(new Error("AuthException"), { status: 403 }), new DOMException("Cancelled", "AbortError")]) {
    await assert.rejects(sdk(async () => { throw error; }).enterprises(1), v => v === error);
  }
  assert.match(failureMessage(new DOMException("Cancelled", "AbortError")), /取消/);
  assert.doesNotMatch(failureMessage(new DOMException("Cancelled", "AbortError")), /401|登录/);
});
test("strict parsers reject envelopes, extra secrets, wrong scopes, mode, malformed revisions, dates and decisions", async () => {
  for (const patch of [{ token: "private" }, { requestedMode: "manage" }, { revision: 1 }, { createdAt: "yesterday" },
    { expiresAt: wire.detail.createdAt }, { decision: null }, { applicant: wire.detail.target },
    { decision: { ...wire.detail.decision, reviewer: wire.detail.target } }]) assert.throws(() => C.accessRequest({ ...wire.detail, ...patch }));
  assert.throws(() => C.accessRequest(wire.detail, "other"));
  assert.throws(() => C.accessRequest(wire.detail, e.enterpriseId, "wrong"));
  for (const data of [{ success: true, data: wire.nonemptyPage }, { ...wire.nonemptyPage, pageSize: 10 },
    { ...wire.nonemptyPage, total: -1 }, { ...wire.nonemptyPage, items: [wire.detail, wire.detail], total: 2 }, { ...wire.emptyPage, unknown: true }])
    await assert.rejects(sdk(async () => data).requests(e.enterpriseId, 1));
});
test("input limits and unknown fields match producer DTO without trimming silently", async () => {
  for (const value of ["", " padded", "padded ", "x".repeat(1001), "bad\u0000", "bad\u007f"]) assert.throws(() => C.reason(value));
  assert.equal(C.reason("x".repeat(1000)).length, 1000); assert.equal(C.reason("a\nb\tc"), "a\nb\tc");
  assert.throws(() => C.createBody({ ...wire.createBody, workspaceId: "untrusted" }));
  assert.throws(() => C.decisionBody({ ...wire.decisionBody, expectedRevision: "1" }));
  let calls = 0; await assert.rejects(sdk(async () => { calls++; }).targets("../escape", 1)); assert.equal(calls, 0);
});
test("initial loading, same identity reload keeps request/review drafts, and nonempty/detail work", async () => {
  const f = fixture(); const d = deferred(); f.api.enterprises = () => d.promise;
  const load = f.s.directory(); assert.equal(f.s.getSnapshot().directoryLoading, true);
  d.resolve(page([e])); await load; await f.s.choose(e); draft(f); await f.s.detail(wire.detail.id); f.s.editDecision("独立复核草稿");
  await f.s.directory(); await f.s.targets(); await f.s.requests(); await f.s.detail();
  const s = f.s.getSnapshot(); assert.equal(s.requestReason, wire.createBody.reason); assert.equal(s.decisionReason, "独立复核草稿");
  assert.equal(s.detail.id, wire.detail.id); assert.equal(s.requests.total, 1); assert.equal(s.conflict, false);
});
test("independent directory/targets/requests pagination survives loading and failure", async () => {
  const f = fixture(); await f.start(); await f.s.targets(2); await f.s.requests(2); await f.s.directory(2);
  assert.equal(f.s.getSnapshot().targetsPage, 2); assert.equal(f.s.getSnapshot().requestsPage, 2); assert.equal(f.s.getSnapshot().directoryPage, 2);
  f.api.targets = async () => { throw { status: 503 }; }; await f.s.targets();
  assert.equal(f.s.getSnapshot().targets, null); assert.equal(f.s.getSnapshot().targetsPage, 2);
  assert.equal(f.s.getSnapshot().requests.items.length, 1); assert.match(f.s.getSnapshot().targetsError, /503/);
});
test("empty pages are actual producer values and each read error clears only its stale result", async () => {
  const f = fixture(); f.api.enterprises = async () => copy(wire.emptyPage); await f.s.directory(); assert.equal(f.s.getSnapshot().enterprises.total, 0);
  f.api.enterprises = async () => page([e]); await f.start();
  f.api.targets = async () => copy(wire.emptyPage); f.api.requests = async () => copy(wire.emptyPage); await f.s.targets(); await f.s.requests();
  assert.equal(f.s.getSnapshot().targets.total, 0); assert.equal(f.s.getSnapshot().requests.total, 0);
  f.api.detail = async () => { throw { status: 404 }; }; await f.s.detail(wire.detail.id); assert.equal(f.s.getSnapshot().detail, null); assert.match(f.s.getSnapshot().detailError, /404/);
  f.api.requests = async () => ({ ...wire.emptyPage, pageSize: 21 }); await f.s.requests(); assert.equal(f.s.getSnapshot().requests, null); assert.match(f.s.getSnapshot().requestsError, /503/);
});
test("create persists only after explicit submit, exact body, server list and fresh store reload", async () => {
  const f = fixture(author); await f.start(); draft(f); assert.equal(f.calls.filter(c => c[0] === "create").length, 0);
  await f.s.create(); assert.deepEqual(f.calls.find(c => c[0] === "create")[1], { ...wire.createBody, idempotencyKey: "action-1" });
  assert.match(f.s.getSnapshot().receipt, /服务端保存/); assert.equal(f.s.getSnapshot().requestReason, "");
  assert.equal(f.s.getSnapshot().requests.items[0].applicant.sysUserId, author);
  const reauthenticated = store(f.api, f.authority, { now: () => now }); await reauthenticated.directory(); await reauthenticated.choose(e);
  assert.equal(reauthenticated.getSnapshot().requests.items[0].id, wire.detail.id);
});
test("failed create retains exact body/key and freezes input until explicit new action", async () => {
  const f = fixture(author); await f.start(); draft(f); const received = [];
  f.api.create = async input => { received.push(copy(input)); throw { status: 503 }; };
  await f.s.create(); f.s.editRequest("禁止暗改重试内容"); await f.s.create();
  assert.equal(f.s.getSnapshot().requestReason, wire.createBody.reason); assert.deepEqual(received[0], received[1]); assert.equal(f.s.getSnapshot().receipt, "");
  f.s.newRequestAction(); f.s.editRequest("明确新操作"); await f.s.create();
  assert.equal(received[2].idempotencyKey, "action-2"); assert.equal(received[2].reason, "明确新操作");
});
test("create409 retains reason, reads latest list, blocks automatic retries and requires explicit new action", async () => {
  const f = fixture(author); await f.start(); draft(f); let mutations = 0;
  f.api.create = async () => { mutations++; throw { status: 409 }; };
  await f.s.create(); assert.equal(f.s.getSnapshot().createConflict, true); assert.equal(f.s.getSnapshot().createLatestReady, true);
  await f.s.create(); assert.equal(mutations, 1); assert.equal(f.s.getSnapshot().requestReason, wire.createBody.reason);
  f.s.newRequestAction(); await f.s.create(); assert.equal(mutations, 2);
});
test("create409 latest list failure cannot release the old operation until a successful explicit refresh", async () => {
  const f = fixture(author); await f.start(); draft(f); let writes = 0;
  f.api.create = async () => { writes++; throw { status: 409 }; }; f.api.requests = async () => { throw { status: 503 }; };
  await f.s.create(); f.s.newRequestAction(); await f.s.create(); assert.equal(writes, 1);
  assert.equal(f.s.getSnapshot().createConflict, true); assert.equal(f.s.getSnapshot().createLatestReady, false);
  f.api.requests = async () => wire.nonemptyPage; await f.s.requests(); f.s.newRequestAction(); await f.s.create(); assert.equal(writes, 2);
});
test("target loading or failed refresh preserves draft but blocks a stale target submit", async () => {
  const f = fixture(author); await f.start(); draft(f); const late = deferred(); f.api.targets = () => late.promise;
  const refresh = f.s.targets(); await f.s.create(); assert.equal(f.calls.some(c => c[0] === "create"), false);
  late.reject({ status: 503 }); await refresh; await f.s.create(); assert.equal(f.calls.some(c => c[0] === "create"), false);
  assert.equal(f.s.getSnapshot().requestReason, wire.createBody.reason); assert.equal(f.s.getSnapshot().selectedTarget.sysUserId, wire.detail.target.sysUserId);
});
test("400/401/403 create failures preserve identity-bound reason without a forged save receipt", async () => {
  for (const status of [400, 401, 403]) {
    const f = fixture(author); await f.start(); draft(f); f.api.create = async () => { throw { status }; }; await f.s.create();
    assert.equal(f.s.getSnapshot().requestReason, wire.createBody.reason); assert.equal(f.s.getSnapshot().receipt, "");
    assert.match(f.s.getSnapshot().mutationError, new RegExp(String(status)));
  }
});
test("initial directory failure, malformed enterprise envelope and out-of-order request pages fail safely", async () => {
  const f = fixture(); f.api.enterprises = async () => { throw { status: 503 }; }; await f.s.directory();
  assert.equal(f.s.getSnapshot().enterprises, null); assert.equal(f.s.getSnapshot().directoryLoading, false); assert.match(f.s.getSnapshot().directoryError, /503/);
  f.api.enterprises = async () => ({ success: true, data: page([e]) }); await f.s.directory(); assert.equal(f.s.getSnapshot().enterprises, null);
  f.api.enterprises = async () => page([e]); await f.start(); const late = deferred();
  f.api.requests = (_e, p) => p === 1 ? late.promise : Promise.resolve(page([], 2, 21));
  const old = f.s.requests(1); await f.s.requests(2); late.resolve(wire.nonemptyPage); await old;
  assert.equal(f.s.getSnapshot().requestsPage, 2); assert.equal(f.s.getSnapshot().requests.page, 2); assert.equal(f.s.getSnapshot().requests.items.length, 0);
});
for (const decision of ["approve", "return"]) test(`independent reviewer explicit ${decision} saves actual exact DTO shape and immutable scope`, async () => {
  const f = fixture(); await open(f); f.s.editDecision(wire.decisionBody.reason, decision);
  await f.s.decide(); const call = f.calls.find(c => c[0] === "decide");
  assert.deepEqual(call.slice(1), [e.enterpriseId, wire.detail.id, { ...wire.decisionBody, idempotencyKey: "action-1", decision }]);
  assert.equal(f.s.getSnapshot().detail.state, decision === "approve" ? "approved" : "returned");
  assert.equal(f.s.getSnapshot().detail.requestedMode, "read"); assert.match(f.s.getSnapshot().receipt, /服务端已保存/);
  await f.s.decide(); assert.equal(f.calls.filter(c => c[0] === "decide").length, 1);
});
test("author, target, no-review, expired, past/corrupt and terminal records fail closed", async () => {
  for (const [actor, rights] of [[author, {}], [wire.detail.target.sysUserId, {}], [reviewer, { canReview: false }]]) {
    const f = fixture(actor, rights); f.api.targets = async () => page([]); await open(f); f.s.editDecision("不应提交"); await f.s.decide();
    assert.equal(f.calls.some(c => c[0] === "decide"), false);
  }
  const a = fixture().authority;
  for (const [r, clock] of [[pending(), Date.parse(wire.detail.expiresAt)], [pending(), Date.parse(wire.detail.createdAt) - 1],
    [pending({ revision: 9 }), now], [wire.detail, now], [pending(), NaN]]) assert.notEqual(reviewDenial(r, a, clock), "");
});
test("no rights never reads or writes; malformed targets and foreign workspace reject", async () => {
  const f = fixture(reviewer, { canRequest: false, canReview: false }); await f.start(); await f.s.detail(wire.detail.id); await f.s.create(); await f.s.decide();
  assert.equal(f.calls.length, 0);
  const bad = fixture(); await bad.s.directory(); bad.api.targets = async () => page([{ sysUserId: reviewer, displayName: "自己" }]); await bad.s.choose(e);
  assert.equal(bad.s.getSnapshot().targets, null); assert.match(bad.s.getSnapshot().targetsError, /503/);
  bad.api.detail = async () => pending({ workspaceId: "foreign" }); await bad.s.detail(wire.detail.id); assert.equal(bad.s.getSnapshot().detail, null);
});
test("explicit original view-only capability reads saved records without request/review authority", async () => {
  const f = fixture(reviewer, { canView: true, canRequest: false, canReview: false }); await open(f);
  assert.equal(f.s.getSnapshot().detail.id, wire.detail.id); assert.equal(f.calls.some(c => c[0] === "targets"), false);
  f.s.editDecision("不能提交"); await f.s.decide(); await f.s.create(); assert.equal(f.calls.some(c => ["create", "decide"].includes(c[0])), false);
  const denied = fixture(reviewer, { canView: false }); await denied.start(); assert.equal(denied.calls.length, 0);
});
test("decision409 reads latest, retains reason/key/base revision and never automatically resubmits", async () => {
  const f = fixture(); await open(f); f.s.editDecision("我的复核草稿"); let count = 0;
  f.api.decide = async () => { count++; throw { status: 409 }; };
  await f.s.decide(); let s = f.s.getSnapshot(); assert.equal(s.conflict, true); assert.equal(s.expectedRevision, 1); assert.equal(s.decisionReason, "我的复核草稿");
  assert.equal(s.latestReady, true); await f.s.decide(); assert.equal(count, 1);
  f.s.newDecisionAction(); await f.s.decide(); assert.equal(count, 2); s = f.s.getSnapshot(); assert.equal(s.expectedRevision, 1);
});
test("409 latest read failure blocks acknowledgement; terminal latest never enables new decision", async () => {
  const f = fixture(); await open(f); f.s.editDecision("保留的复核理由"); f.api.decide = async () => { throw { status: 409 }; };
  f.api.detail = async () => { throw { status: 503 }; }; await f.s.decide(); f.s.newDecisionAction();
  assert.equal(f.s.getSnapshot().conflict, true); assert.equal(f.s.getSnapshot().latestReady, false); assert.equal(f.s.getSnapshot().decisionReason, "保留的复核理由");
  f.api.detail = async () => copy(wire.detail); await f.s.detail(); f.s.newDecisionAction(); assert.equal(f.s.getSnapshot().conflict, true);
});
test("ordinary failed decision exact retry retains key and frozen choice/reason", async () => {
  const f = fixture(); await open(f); f.s.editDecision("复核原因", "return"); const attempts = [];
  f.api.decide = async (_e, _r, input) => { attempts.push(copy(input)); throw new DOMException("Cancelled", "AbortError"); };
  await f.s.decide(); f.s.editDecision("暗改", "approve"); await f.s.decide(); assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(f.s.getSnapshot().decisionReason, "复核原因"); assert.equal(f.s.getSnapshot().decision, "return");
  assert.doesNotMatch(f.s.getSnapshot().mutationError, /401/);
});
test("wrong mutation receipt never produces success", async () => {
  const f = fixture(author); await f.start(); draft(f); f.api.create = async () => pending({ reason: "服务端不匹配" }); await f.s.create();
  assert.equal(f.s.getSnapshot().receipt, ""); assert.equal(f.s.getSnapshot().requestReason, wire.createBody.reason);
  const d = fixture(); await open(d); d.s.editDecision("复核理由"); d.api.decide = async () => copy(wire.detail); await d.s.decide();
  assert.equal(d.s.getSnapshot().receipt, ""); assert.equal(d.s.getSnapshot().detail.state, "pending");
});
test("401/403 clears old server content/receipts and ignores other late readers", async () => {
  for (const status of [401, 403]) {
    const f = fixture(); await open(f); const late = deferred(); f.api.requests = () => late.promise;
    const read = f.s.requests(); f.api.targets = async () => { throw { status }; }; await f.s.targets();
    late.resolve(wire.nonemptyPage); await read;
    assert.equal(f.s.getSnapshot().accessRejected, true); assert.equal(f.s.getSnapshot().requests, null); assert.equal(f.s.getSnapshot().detail, null);
    assert.equal(f.s.getSnapshot().enterprise, null); assert.equal(f.s.getSnapshot().receipt, "");
  }
});
test("identity/effective-right disposal clears drafts and ignores late POST/GET without follow-up saves", async () => {
  for (const mutation of ["create", "decision"]) {
    const f = fixture(mutation === "create" ? author : reviewer); await open(f); const late = deferred();
    if (mutation === "create") { draft(f); f.api.create = () => late.promise; } else { f.s.editDecision("复核草稿"); f.api.decide = () => late.promise; }
    const run = mutation === "create" ? f.s.create() : f.s.decide(), callCount = f.calls.length;
    f.s.dispose(); late.resolve(mutation === "create" ? pending() : copy(wire.detail)); await run;
    assert.equal(f.s.getSnapshot().requestReason, ""); assert.equal(f.s.getSnapshot().decisionReason, ""); assert.equal(f.s.getSnapshot().receipt, "");
    assert.equal(f.s.getSnapshot().detail, null); assert.equal(f.calls.length, callCount);
    const changed = store(f.api, { ...f.authority, canRequest: false, canReview: false }); await changed.directory(); assert.equal(f.calls.length, callCount);
  }
  const f = fixture(); const late = deferred(); f.api.enterprises = () => late.promise; const run = f.s.directory(); f.s.dispose(); late.resolve(page([e])); await run;
  assert.equal(f.s.getSnapshot().enterprises, null);
});
test("stale detail A/close responses and enterprise switch never overwrite the new selection", async () => {
  const f = fixture(); await f.start(); const late = deferred(); f.api.detail = () => late.promise;
  const run = f.s.detail(wire.detail.id); f.s.closeDetail(); late.resolve(pending()); await run; assert.equal(f.s.getSnapshot().detail, null);
  const second = { ...e, enterpriseId: "enterprise-B", workspaceId: "workspace-B" };
  f.api.enterprises = async () => page([e, second]); await f.s.directory();
  const older = deferred(); f.api.requests = id => id === e.enterpriseId ? older.promise : Promise.resolve(page([]));
  const first = f.s.requests(); await f.s.choose(second); older.resolve(wire.nonemptyPage); await first;
  assert.equal(f.s.getSnapshot().enterprise.enterpriseId, second.enterpriseId); assert.equal(f.s.getSnapshot().requests.total, 0);
});
test("actual original PageHeading/AntD render labels, empty/error/loading/nonempty and safe long IDs", async () => {
  const f = fixture(); const render = () => renderToStaticMarkup(React.createElement(View, { state: f.s.getSnapshot(), store: f.s, authority: f.authority, connected: true, now }));
  assert.match(render(), /admin-page-heading/); await f.start(); let html = render(); assert.match(html, /申请人/); assert.match(html, /待复核/); assert.match(html, /admin-table-panel/);
  f.api.targets = async () => { throw { status: 503 }; }; await f.s.targets(); html = render(); assert.match(html, /503/);
  const details = renderToStaticMarkup(React.createElement(Details, { request: { ...wire.detail, id: "X".repeat(128) }, enterpriseName: e.name }));
  assert.match(details, /X{128}/); assert.match(details, /企业访问 read/); assert.match(details, /复核管理员/); assert.match(details, /独立核对/);
  const component = renderToStaticMarkup(React.createElement(Component, { api: f.api, identityKey: "trusted-session-rights", ...f.authority })); assert.match(component, /企业访问授权复核/);
  const css = readFileSync(new URL("./admin-access-review.module.css", import.meta.url), "utf8"); assert.match(css, /overflow-wrap: anywhere/); assert.match(css, /max-width: 720px/);
});
