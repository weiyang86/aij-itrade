import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
  moduleTypes: { [fileURLToPath(new URL("../../../../../../packages/ui/src/index.ts", import.meta.url))]: "cjs" } });
// Execute the real original PageHeading source; no shared-package build or production fallback.
require("tsconfig-paths").register({ baseUrl: fileURLToPath(new URL("../../../../../..", import.meta.url)), paths: { "@aij/ui": ["packages/ui/src/index.ts"] } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { KnowledgeSharingPanel, KnowledgeSharingView } = require("./panel.tsx");
const { createKnowledgeSharingController } = require("./state.ts");
const { createKnowledgeSharingApi } = require("./api.ts");
const model = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const content = "合成售后响应为两个工作日。<script>alert('untrusted')</script>";
const sha = value => createHash("sha256").update(value).digest("hex");
const time = "2026-11-30T00:00:00.000Z", enterpriseId = "enterprise-A", memberId = "member-author";
const metadata = (patch = {}) => ({ documentId: "csource00000000000000001", documentCode: "synthetic-support", title: "合成售后资料",
  sourceRevision: 7, sourceDigest: sha(content), authorMemberId: memberId, savedAt: time, ...patch });
const publication = (patch = {}) => ({ id: "publication-1", requestId: "request-1", documentId: metadata().documentId,
  sourceRevision: 7, sourceDigest: sha(content), status: "published", current: true, revision: 901,
  publishedByMemberId: "member-publisher", publishedAt: time, withdrawnByMemberId: null, withdrawnAt: null, withdrawalReason: null, ...patch });
const request = (patch = {}) => ({ id: "request-1", enterpriseId, documentId: metadata().documentId, sourceRevision: 7, sourceDigest: sha(content),
  purpose: "供本企业售后使用", scope: "enterprise", authorMemberId: memberId, applicantMemberId: memberId, status: "pending", revision: 17, createdAt: time,
  decision: null, publication: null, source: { ...metadata(), content }, ...patch });
const approved = (patch = {}) => request({ status: "approved", revision: 38,
  decision: { decision: "approve", reason: "准确版本已复核", reviewerMemberId: "member-reviewer", decidedAt: time }, ...patch });
const released = (patch = {}) => approved({ publication: publication(), revision: 55, ...patch });
const published = () => [{ ...publication(), enterpriseId, purpose: "供本企业售后使用", source: metadata() }];
const citation = (patch = {}) => ({ ...metadata(), publicationId: "publication-1", requestId: "request-1", excerpt: content, evidenceCoverage: 1,
  locations: [{ start: 0, end: content.length, text: content }], ...patch });
const evidence = (patch = {}) => ({ result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: 1, citations: [citation()], ...patch });
const source = (patch = {}) => ({ ...citation(), content, sourceState: "PUBLISHED_VERSION", ...patch });
const page = (items, n = 1) => ({ items, total: items.length, page: n, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, patch = {}) {
  let sequence = 0;
  const api = { sources: async () => page([metadata()]), requests: async () => page([request()]), apply: async () => request(), read: async () => request(),
    decide: async () => approved(), publish: async () => released(), withdraw: async () => released({ revision: 80, publication: publication({ status: "withdrawn", current: false,
      revision: 902, withdrawnByMemberId: "member-publisher", withdrawnAt: time, withdrawalReason: "合成撤回理由" }) }),
    published: async () => page(published()), query: async () => evidence(), source: async () => source(), ...overrides };
  const props = { api, enterprise: { id: enterpriseId, name: "合成企业A", synthetic: true }, sessionKey: "opaque-lifecycle-A", memberId,
    permissions: { view: true, operate: true, manage: true, query: true, review: true, publish: true }, ...patch };
  const c = createKnowledgeSharingController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => `stable-key-${++sequence}` });
  return { api, props, c };
}
const html = f => renderToStaticMarkup(React.createElement(KnowledgeSharingView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
const signal = () => new AbortController().signal;

test("wire adapter freezes exact routes, scope, request revision, whitelist, no-store and abort", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createKnowledgeSharingApi(async (...args) => { calls.push(args); return {}; }, fence), s = signal();
  await api.sources("enterprise A", 2, s); await api.requests("enterprise A", "review", 3, s);
  await api.apply({ enterpriseId, documentId: "csource", sourceRevision: 7, purpose: "合成用途", idempotencyKey: "same-key", role: "admin", workspaceId: "forged" }, s);
  await api.read(enterpriseId, "id /?", s);
  await api.decide("id /?", { enterpriseId, expectedRevision: 38, decision: "return", reason: "合成理由", memberId: "forged" }, s);
  await api.publish("request-1", { enterpriseId, expectedRevision: 38, idempotencyKey: "publish-key", revision: 901 }, s);
  await api.withdraw("request-1", { enterpriseId, expectedRevision: 55, idempotencyKey: "withdraw-key", reason: "合成撤回", sourceRevision: 7 }, s);
  await api.published(enterpriseId, 2, s); await api.query(enterpriseId, "售后", s); await api.source(enterpriseId, "pub /?", "售后 /?", s);
  assert.match(calls[0][0], /sources\?enterpriseId=enterprise\+A&page=2&pageSize=20$/);
  assert.match(calls[1][0], /queue=review&page=3&pageSize=20$/); assert.match(calls[3][0], /id%20%2F%3F\?enterpriseId=/);
  assert.deepEqual(JSON.parse(calls[2][1].body), { enterpriseId, documentId: "csource", sourceRevision: 7, purpose: "合成用途", idempotencyKey: "same-key" });
  assert.deepEqual(JSON.parse(calls[4][1].body), { enterpriseId, expectedRevision: 38, decision: "return", reason: "合成理由" });
  assert.deepEqual(JSON.parse(calls[5][1].body), { enterpriseId, expectedRevision: 38, idempotencyKey: "publish-key" });
  assert.deepEqual(JSON.parse(calls[6][1].body), { enterpriseId, expectedRevision: 55, idempotencyKey: "withdraw-key", reason: "合成撤回" });
  assert.match(calls[7][0], /published\?enterpriseId=enterprise-A&page=2&pageSize=20$/);
  assert.match(calls[9][0], /publications\/pub%20%2F%3F\/source\?enterpriseId=enterprise-A&query=/);
  calls.forEach(([, init]) => { assert.equal(init.signal, s); assert.equal(init.cache, "no-store"); assert.equal(init.workspaceId, undefined); });
});

test("original fence discards late successes and late denials without revoking a new session", async () => {
  for (const denial of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const pending = createKnowledgeSharingApi(() => wait.promise, fence, () => denied++).published(enterpriseId, 1);
    fence.invalidate(); fence.activate();
    if (denial) wait.reject({ status: 403 }); else wait.resolve([]);
    await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE");
    assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
});

test("real denial invalidates original fence, while client cancellation never becomes 401", async () => {
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  await assert.rejects(createKnowledgeSharingApi(async () => { throw { status: 403 }; }, fence, () => denied++).published(enterpriseId, 1));
  assert.equal(denied, 1); assert.throws(() => fence.begin()); fence.activate();
  await assert.rejects(createKnowledgeSharingApi(async () => { throw { status: 401, name: "AbortError" }; }, fence, () => denied++).published(enterpriseId, 1));
  assert.equal(denied, 1); assert.doesNotThrow(() => fence.begin());
  const denial = { status: 403 };
  await assert.rejects(createKnowledgeSharingApi(async () => { throw denial; }, fence, () => { throw new Error("host callback failed"); }).published(enterpriseId, 1),
    error => error === denial); // A host callback failure must not turn a real denial into a generic error.
});

test("aborting a controller protects the new API view even when the old transport ignores abort", async () => {
  for (const denial of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(), abort = new AbortController(); fence.activate(); let denied = 0;
    const api = createKnowledgeSharingApi(() => wait.promise, fence, () => denied++);
    const pending = api.query(enterpriseId, "旧查询", abort.signal); abort.abort();
    if (denial) wait.reject({ status: 403 }); else wait.resolve(evidence());
    await assert.rejects(pending, error => error.name === "AbortError"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
});

test("unconnected and read-only views cannot write or claim successful operations", async () => {
  let writes = 0;
  const f = fixture({ apply: async () => { writes++; return request(); } }, { permissions: { view: true, operate: false, manage: true, query: true, review: true, publish: true } });
  await f.c.start(); f.c.selectSource(metadata().documentId); f.c.setPurpose("合成用途"); await f.c.apply();
  await f.c.openRequest("request-1"); await f.c.decide("approve"); await f.c.publish(); await f.c.withdraw();
  f.c.closeRequest();
  assert.equal(writes, 0); assert.equal(f.c.getSnapshot().selected, null); assert.match(html(f), /当前只读/);
  const disconnected = fixture({}, { api: null }); await disconnected.c.start();
  assert.match(html(disconnected), /后台尚未连接/); assert.equal(disconnected.c.getSnapshot().notice, "");
  assert.match(renderToStaticMarkup(React.createElement(KnowledgeSharingPanel, { ...f.props, enterprise: null })), /请先选择已授权企业/);
  assert.match(renderToStaticMarkup(React.createElement(KnowledgeSharingPanel, { ...f.props, permissions: { ...f.props.permissions, view: false } })), /没有企业知识共享访问权限/);
});

test("query-only members read published evidence with no operation or role inference", async () => {
  let privateReads = 0;
  const f = fixture({ sources: async () => { privateReads++; return page([]); }, requests: async () => { privateReads++; return page([]); } },
    { permissions: { view: true, operate: false, manage: false, query: true, review: false, publish: false } });
  await f.c.start(); f.c.setQuery("售后"); await f.c.search(); await f.c.openSource(f.c.getSnapshot().search.citations[0]);
  assert.equal(privateReads, 0); assert.equal(f.c.getSnapshot().source.sourceRevision, 7);
  f.c.closeSource();
  assert.match(html(f), /按关键词查找已发布资料中的原文片段/);
  assert.doesNotMatch(html(f), /本人服务器版本与共享用途/);
});

test("self-review is blocked for both source author and applicant even with explicit review grant", async () => {
  for (const actor of [memberId, "member-applicant"]) {
    let decisions = 0;
    const f = fixture({ read: async () => request({ applicantMemberId: "member-applicant" }), decide: async () => { decisions++; return approved(); } }, { memberId: actor });
    await f.c.openRequest("request-1"); f.c.setReason("合成自审理由"); await f.c.decide("approve"); await f.c.decide("return");
    assert.equal(decisions, 0);
  }
});

test("review queue requires operate+review; permission object mutation cannot elevate the controller", async () => {
  let reads = 0;
  const permissions = { view: true, operate: true, manage: false, query: false, review: false, publish: false };
  const f = fixture({ requests: async () => { reads++; return page([]); } }, { permissions });
  permissions.review = true; await f.c.loadRequests("review"); assert.equal(reads, 0);
  const reviewer = fixture({ requests: async () => { reads++; return page([request()]); } }, { memberId: "member-reviewer", permissions: { ...permissions } });
  await reviewer.c.start(); assert.equal(reads, 1); assert.equal(reviewer.c.getSnapshot().queue, "review");
});

test("application double-click is suppressed and uncertain retry retains its original idempotency key", async () => {
  const calls = [], wait = deferred();
  const f = fixture({ apply: async input => { calls.push(input); if (calls.length === 1) return wait.promise; return request(); } });
  await f.c.loadSources(); f.c.selectSource(metadata().documentId); f.c.setPurpose("供本企业售后使用");
  const first = f.c.apply(); await f.c.apply(); assert.equal(calls.length, 1);
  wait.reject({ status: 503 }); await first; await f.c.apply();
  assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey); assert.equal(f.c.getSnapshot().detail.id, "request-1");
  assert.equal(f.c.getSnapshot().purpose, "供本企业售后使用"); assert.match(f.c.getSnapshot().notice, /服务器保存/);
});

test("approval is a separate transition; publication uses request CAS, never publication/source revision", async () => {
  const decisions = [], publishes = [], withdrawals = [];
  const reviewer = fixture({ decide: async (id, input) => { decisions.push({ id, input }); return approved(); } }, { memberId: "member-reviewer" });
  await reviewer.c.openRequest("request-1"); reviewer.c.setReason("已核对准确版本"); await reviewer.c.decide("approve");
  assert.equal(decisions[0].input.expectedRevision, 17); assert.equal(reviewer.c.getSnapshot().detail.publication, null);
  assert.match(reviewer.c.getSnapshot().notice, /尚未发布/);
  const publisher = fixture({ read: async () => approved(), publish: async (id, input) => { publishes.push({ id, input }); return released(); },
    withdraw: async (id, input) => { withdrawals.push({ id, input }); return released({ revision: 80, publication: publication({ status: "withdrawn", current: false,
      revision: 902, withdrawnByMemberId: "member-publisher", withdrawnAt: time, withdrawalReason: input.reason }) }); } }, { memberId: "member-publisher" });
  await publisher.c.openRequest("request-1"); await publisher.c.publish(); assert.equal(publishes[0].input.expectedRevision, 38);
  assert.equal(publisher.c.getSnapshot().detail.publication.revision, 901); assert.match(publisher.c.getSnapshot().notice, /当前可供本企业/);
  publisher.c.setWithdrawalReason("合成撤回理由"); await publisher.c.withdraw(); assert.equal(withdrawals[0].input.expectedRevision, 55);
  assert.equal(publisher.c.getSnapshot().detail.revision, 80); assert.match(publisher.c.getSnapshot().notice, /已撤回/);
});

test("pending/returned requests cannot publish, and missing return/withdraw reasons cannot mutate", async () => {
  let calls = 0;
  const f = fixture({ publish: async () => { calls++; return released(); }, decide: async () => { calls++; return approved(); }, withdraw: async () => { calls++; return released(); } }, { memberId: "member-reviewer" });
  await f.c.openRequest("request-1"); await f.c.publish(); await f.c.decide("return"); await f.c.withdraw(); assert.equal(calls, 0);
});

test("409 preserves purpose/reasons/query, clears stale records, and requires rereading a real CAS", async () => {
  const calls = []; let reread = false;
  const f = fixture({ read: async () => reread ? approved({ revision: 123 }) : approved(), publish: async (_id, input) => {
    calls.push(input); if (calls.length === 1) throw { status: 409 }; return released({ revision: 124 });
  } }, { memberId: "member-publisher" });
  f.c.setPurpose("未提交用途"); f.c.setReason("未提交审核理由"); f.c.setWithdrawalReason("未提交撤回理由"); f.c.setQuery("保留关键词");
  await f.c.openRequest("request-1"); f.c.setReason("未提交审核理由"); f.c.setWithdrawalReason("未提交撤回理由"); await f.c.publish();
  const s = f.c.getSnapshot(); assert.equal(s.purpose, "未提交用途"); assert.equal(s.reason, "未提交审核理由"); assert.equal(s.withdrawalReason, "未提交撤回理由");
  assert.equal(s.query, "保留关键词"); assert.equal(s.detail, null); assert.equal(s.requestId, "request-1"); assert.match(s.error, /重新读取准确版本/);
  await f.c.publish(); assert.equal(calls.length, 1); reread = true; await f.c.openRequest(); await f.c.publish(); assert.equal(calls[1].expectedRevision, 123);
});

test("publish and withdraw retries reuse exact keys and block simultaneous repeated actions", async () => {
  for (const kind of ["publish", "withdraw"]) {
    const calls = [], wait = deferred();
    const f = fixture({ read: async () => kind === "publish" ? approved() : released(), [kind]: async (_id, input) => {
      calls.push(input); if (calls.length === 1) return wait.promise;
      return kind === "publish" ? released() : released({ publication: publication({ status: "withdrawn", current: false,
        withdrawnByMemberId: "member-publisher", withdrawnAt: time, withdrawalReason: input.reason }) });
    } }, { memberId: "member-publisher" });
    await f.c.openRequest("request-1"); f.c.setWithdrawalReason("合成撤回理由"); const pending = f.c[kind](); await f.c[kind]();
    assert.equal(calls.length, 1); wait.reject({ status: 503 }); await pending; await f.c[kind]();
    assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey); assert.equal(calls[0].expectedRevision, calls[1].expectedRevision);
  }
});

test("an application/page/detail cannot cross enterprise, own-source or applicant bindings", async () => {
  for (const [load, property, overrides] of [
    ["loadSources", "sources", { sources: async () => page([metadata({ authorMemberId: "other-member" })]) }],
    ["loadRequests", "requests", { requests: async () => page([request({ enterpriseId: "enterprise-B" })]) }],
    ["loadRequests", "requests", { requests: async () => page([request({ applicantMemberId: "other-member" })]) }],
  ]) {
    const f = fixture(overrides); await f.c[load](); assert.equal(f.c.getSnapshot()[property], null); assert.match(f.c.getSnapshot().error, /暂时不可用/);
  }
  const f = fixture({ read: async () => request({ enterpriseId: "enterprise-B" }) }); await f.c.openRequest("request-1");
  assert.equal(f.c.getSnapshot().detail, null); assert.match(f.c.getSnapshot().error, /暂时不可用/);
  const forged = fixture({ apply: async () => request({ applicantMemberId: "other-member" }) });
  await forged.c.loadSources(); forged.c.selectSource(metadata().documentId); forged.c.setPurpose("供本企业售后使用"); await forged.c.apply();
  assert.equal(forged.c.getSnapshot().detail, null); assert.equal(forged.c.getSnapshot().notice, ""); assert.match(forged.c.getSnapshot().error, /暂时不可用/);
});

test("source content/digest/positions and publication bindings must match the exact evidence", async () => {
  assert.equal((await model.source(source(), citation(), signal())).sourceRevision, 7);
  for (const patch of [{ content: "被替换正文" }, { sourceRevision: 8 }, { publicationId: "other-pub" }, { title: "被替换标题" },
    { locations: [{ start: 1, end: content.length + 1, text: content }] }, { excerpt: "伪造摘录" }]) {
    await assert.rejects(model.source(source(patch), citation(), signal()));
  }
  assert.throws(() => model.request(request({ sourceDigest: "0".repeat(64) }), enterpriseId));
  assert.throws(() => model.request(approved({ decision: { decision: "approve", reason: "", reviewerMemberId: memberId, decidedAt: time } }), enterpriseId));
  assert.throws(() => model.published(page([{ ...published()[0], current: false }]), enterpriseId));
  assert.throws(() => model.search(evidence({ result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE" })));
});

test("private draft V8 never replaces an immutable approved/publication V7", async () => {
  const f = fixture({ sources: async () => page([metadata({ sourceRevision: 8, sourceDigest: sha("私有新草稿") })]), read: async () => released() });
  await f.c.loadSources(); await f.c.openRequest("request-1");
  assert.equal(f.c.getSnapshot().detail.sourceRevision, 7); assert.equal(f.c.getSnapshot().sources.items[0].sourceRevision, 8);
  f.c.setQuery("售后"); await f.c.search(); await f.c.openSource(f.c.getSnapshot().search.citations[0]); assert.equal(f.c.getSnapshot().source.content, content);
});

test("query edits and source switching discard late success and late denial", async () => {
  const oldQuery = deferred(), oldSource = deferred(); let queryCalls = 0, sourceCalls = 0;
  const second = citation({ publicationId: "publication-2", requestId: "request-2" });
  const f = fixture({ query: async () => ++queryCalls === 1 ? oldQuery.promise : evidence({ citations: [citation(), second] }),
    source: async (_enterprise, pub) => ++sourceCalls === 1 ? oldSource.promise : source({ publicationId: pub, requestId: "request-2" }) });
  f.c.setQuery("旧关键词"); const pendingQuery = f.c.search(); f.c.setQuery("新关键词"); await f.c.search(); oldQuery.resolve(evidence()); await pendingQuery;
  assert.equal(f.c.getSnapshot().searchedQuery, "新关键词"); assert.equal(f.c.getSnapshot().search.citations.length, 2);
  const items = f.c.getSnapshot().search.citations, pendingSource = f.c.openSource(items[0]); await f.c.openSource(items[1]);
  oldSource.reject({ status: 403 }); await pendingSource;
  assert.equal(f.c.getSnapshot().denied, false); assert.equal(f.c.getSnapshot().source.publicationId, "publication-2");
});

test("new query input cancels initialization instead of being overwritten by automatic reads", async () => {
  const wait = deferred(); let laterReads = 0;
  const f = fixture({ sources: async () => wait.promise, requests: async () => { laterReads++; return page([]); }, published: async () => { laterReads++; return page([]); } });
  const starting = f.c.start(); f.c.setQuery("新输入"); wait.resolve(page([metadata()])); await starting;
  assert.equal(laterReads, 0); assert.equal(f.c.getSnapshot().query, "新输入"); assert.equal(f.c.getSnapshot().sources, null);
});

test("withdrawal clears already-open source/results and old published-source access fails closed", async () => {
  const f = fixture({ read: async () => released() }, { memberId: "member-publisher" });
  f.c.setQuery("售后"); await f.c.search(); await f.c.openSource(f.c.getSnapshot().search.citations[0]);
  await f.c.openRequest("request-1"); f.c.setWithdrawalReason("合成撤回理由"); await f.c.withdraw();
  assert.equal(f.c.getSnapshot().search, null); assert.equal(f.c.getSnapshot().source, null); assert.equal(f.c.getSnapshot().published, null);
  const unavailable = fixture({ source: async () => { throw { status: 404 }; } }); unavailable.c.setQuery("售后"); await unavailable.c.search();
  await unavailable.c.openSource(unavailable.c.getSnapshot().search.citations[0]);
  assert.equal(unavailable.c.getSnapshot().search, null); assert.equal(unavailable.c.getSnapshot().source, null); assert.match(unavailable.c.getSnapshot().error, /撤回、替换/);
});

test("session disposal and visibility suspension erase server data and fence delayed responses", async () => {
  for (const denial of [false, true]) {
    const wait = deferred(), f = fixture({ query: async () => wait.promise }); f.c.setQuery("未提交查询");
    const pending = f.c.search(); f.c.dispose(); if (denial) wait.reject({ status: 401 }); else wait.resolve(evidence()); await pending;
    assert.equal(f.c.getSnapshot().search, null); assert.equal(f.c.getSnapshot().query, ""); assert.equal(f.c.getSnapshot().denied, false);
  }
  const f = fixture(); await f.c.start(); f.c.setPurpose("未提交用途"); f.c.setQuery("未提交查询"); f.c.clearPrivate();
  assert.equal(f.c.getSnapshot().sources, null); assert.equal(f.c.getSnapshot().published, null); assert.equal(f.c.getSnapshot().purpose, "未提交用途");
  assert.equal(f.c.getSnapshot().query, "未提交查询"); assert.equal(f.c.getSnapshot().suspended, true); await f.c.resume(); assert.equal(f.c.getSnapshot().published.items.length, 1);
});

test("client cancellation preserves inputs; a real 401/403 clears all private state", async () => {
  for (const status of [401, 403]) {
    const f = fixture({ query: async () => { throw { status }; } }); f.c.setPurpose("用途"); f.c.setQuery("查询"); await f.c.search();
    assert.equal(f.c.getSnapshot().denied, true); assert.equal(f.c.getSnapshot().query, ""); assert.equal(f.c.getSnapshot().purpose, "");
  }
  const f = fixture({ query: async () => { throw { name: "AbortError", status: 401 }; } }); f.c.setPurpose("用途"); f.c.setQuery("查询"); await f.c.search();
  assert.equal(f.c.getSnapshot().denied, false); assert.equal(f.c.getSnapshot().suspended, true); assert.equal(f.c.getSnapshot().query, "查询"); assert.equal(f.c.getSnapshot().purpose, "用途");
});

test("unexpected mutation results cannot claim published success", async () => {
  const f = fixture({ read: async () => approved(), publish: async () => approved() }, { memberId: "member-publisher" });
  await f.c.openRequest("request-1"); await f.c.publish(); assert.equal(f.c.getSnapshot().notice, ""); assert.match(f.c.getSnapshot().error, /暂时不可用/);
});

test("SSR labels real term evidence and escapes all untrusted text without a fake answer", async () => {
  const f = fixture({ published: async () => page([{ ...published()[0], source: metadata({ title: "<img src=x onerror=alert(1)>合成" }) }]) });
  await f.c.start(); f.c.setQuery("售后"); await f.c.search(); const markup = html(f);
  assert.match(markup, /&lt;script&gt;/); assert.match(markup, /&lt;img/); assert.doesNotMatch(markup, /<script>|<img src=x/);
  assert.match(markup, /批准的资料均不可检索/); assert.match(markup, /按关键词查找已发布资料中的原文片段/);
  assert.match(markup, /原文位置 0–/); assert.match(markup, /仅限本企业/);
});

test("published directory consumes the server paginated envelope, preserves total and switches pages", async () => {
  const requested = [], response = n => ({ ...page(published(), n), total: 21 });
  const f = fixture({ published: async (scope, n) => { assert.equal(scope, enterpriseId); requested.push(n); return response(n); } },
    { permissions: { view: true, query: true, manage: false, operate: false, review: false, publish: false } });
  await f.c.start(); assert.equal(f.c.getSnapshot().error, ""); assert.equal(f.c.getSnapshot().published.total, 21);
  await f.c.loadPublished(2); assert.deepEqual(requested, [1, 2]);
  assert.equal(f.c.getSnapshot().published.page, 2); assert.match(html(f), /发布目录分页/);
  await f.c.loadPublished(0); assert.deepEqual(requested, [1, 2]);
  assert.throws(() => model.published(published(), enterpriseId)); // The former array contract must fail.
  assert.throws(() => model.published(response(2), enterpriseId, 1));
  assert.throws(() => model.published(page([{ ...published()[0], enterpriseId: "other-enterprise" }]), enterpriseId));
  assert.throws(() => model.published({ ...response(1), items: [published()[0], published()[0]] }, enterpriseId));
});

test("catalog details only open the listed immutable publication and clear on withdrawal", async () => {
  const calls = [];
  const f = fixture({ source: async (...args) => { calls.push(args); return source({ excerpt: "", locations: [] }); } });
  await f.c.start();
  const row = f.c.getSnapshot().published.items[0];
  await f.c.openPublication({ ...row, id: "other-publication" });
  assert.equal(calls.length, 0);
  await f.c.openPublication(row);
  assert.deepEqual(calls[0].slice(0, 3), [enterpriseId, row.id, row.source.documentCode]);
  assert.equal(f.c.getSnapshot().source.content, content);
  assert.equal(f.c.getSnapshot().publication, row);
  f.c.clearPrivate();
  assert.equal(f.c.getSnapshot().source, null);
  assert.equal(f.c.getSnapshot().publication, null);

  const withdrawn = fixture({ source: async () => { throw { status: 404 }; } });
  await withdrawn.c.start();
  await withdrawn.c.openPublication(withdrawn.c.getSnapshot().published.items[0]);
  assert.equal(withdrawn.c.getSnapshot().source, null);
  assert.equal(withdrawn.c.getSnapshot().publication, null);
  await assert.rejects(model.publishedSource(source({ sourceRevision: 9 }), row, signal()));
  await assert.rejects(model.publishedSource(source({ content: content + "追加内容" }), row, signal()));
});
