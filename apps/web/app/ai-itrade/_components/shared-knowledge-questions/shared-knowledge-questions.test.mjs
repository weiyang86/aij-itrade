import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { SharedKnowledgeQuestionsView, SharedKnowledgeQuestionsPanel } = require("./panel.tsx");
const { createSharedKnowledgeQuestionsController } = require("./state.ts"), { createSharedKnowledgeQuestionsApi } = require("./api.ts");
const model = require("./model.ts"), { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { serializedContractSample, sampleService, sampleQuestion, sampleRequest, sampleEnterpriseId, sampleQuestionId } = require("../../../../../api/src/plugins/ai-itrade/shared-knowledge-questions/contract-sample.ts");
// Actual API DTO -> service -> projection -> JSON. No handwritten source-page success fixture.
const wire = await serializedContractSample(), copy = value => structuredClone(value);
const source = () => copy(wire.sources.items[0]), question = () => copy(wire.detail), original = () => copy(wire.original), exported = () => copy(wire.exported);
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { resolve, reject, promise }; };
function fixture(patch = {}, propsPatch = {}) {
  const api = { sources: async () => copy(wire.sources), submit: async () => question(), list: async () => copy(wire.history),
    read: async () => question(), source: async () => original(), exportQuestion: async () => exported(), ...patch };
  const props = { api, enterprise: { id: sampleEnterpriseId, name: "合成企业A" }, memberId: "member-A", sessionKey: "session-A",
    permissions: { view: true, operate: true, export: true }, ...propsPatch };
  let count = 0;
  const c = createSharedKnowledgeQuestionsController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => `request-${++count}` });
  return { props, c };
}
async function prepared(patch = {}, propsPatch = {}) {
  const f = fixture(patch, propsPatch); await f.c.start(); f.c.selectSource(source().id); f.c.setQuery("需要核实什么？"); return f;
}
const html = f => renderToStaticMarkup(React.createElement(SharedKnowledgeQuestionsView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

test("UI consumes actual service serialized SharingPage and rejects legacy arrays/incorrect counts", async () => {
  const f = await prepared(); assert.equal(f.c.getSnapshot().sources.items[0].id, source().id); assert.equal(f.c.getSnapshot().history.items[0].question.id, sampleQuestionId);
  assert.match(html(f), /合成企业交付资料/); assert.match(html(f), /本人共享问答历史/);
  assert.deepEqual(model.page(wire.sourcePage2, 2, model.source, s => s.id), wire.sourcePage2);
  for (const value of [wire.sources.items, { ...wire.sources, pageSize: 100 }, { ...wire.sources, total: 0 }, { ...wire.sources, items: [source(), source()] }]) {
    assert.throws(() => model.page(value, 1, model.source, s => s.id));
  }
  await f.c.submit(); assert.equal(f.c.getSnapshot().result.query, "需要核实什么?");
});
test("six endpoints preserve SDK envelope/CID/CSRF path, no-store, signal and exact POST allowlist", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createSharedKnowledgeQuestionsApi(async (...args) => { calls.push(args); return {}; }, fence), signal = new AbortController().signal;
  await api.sources("enterprise A", 2, 20, signal);
  await api.submit({ enterpriseId: "enterprise A", publicationId: source().id, question: "问题", idempotencyKey: "key", content: "forged", role: "admin", sourceRevision: 99 }, signal);
  await api.list("enterprise A", 1, 20, signal); await api.read("enterprise A", "id /?", signal);
  await api.source("enterprise A", sampleQuestionId, signal); await api.exportQuestion("enterprise A", sampleQuestionId, signal);
  assert.match(calls[0][0], /shared-knowledge-questions\/sources\?enterpriseId=enterprise\+A&page=2&pageSize=20$/);
  assert.deepEqual(JSON.parse(calls[1][1].body), { enterpriseId: "enterprise A", publicationId: source().id, question: "问题", idempotencyKey: "key" });
  assert.match(calls[3][0], /questions\/id%20%2F%3F\?/); assert.match(calls[4][0], /\/source\?/); assert.match(calls[5][0], /\/export\?/);
  for (const [, init] of calls) { assert.equal(init.signal, signal); assert.equal(init.cache, "no-store"); assert.equal(init.workspaceId, undefined); }
});
test("original fence rejects old successes/denials without invalidating the new live identity", async () => {
  for (const denied of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let deniedCalls = 0;
    const api = createSharedKnowledgeQuestionsApi(() => wait.promise, fence, () => deniedCalls++), promise = api.list(sampleEnterpriseId, 1, 20);
    fence.invalidate(); fence.activate(); if (denied) wait.reject({ status: 403 }); else wait.resolve(copy(wire.history));
    await assert.rejects(promise, e => e.code === "UI_RESPONSE_STALE"); assert.equal(deniedCalls, 0); assert.doesNotThrow(() => fence.begin());
  }
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  await assert.rejects(createSharedKnowledgeQuestionsApi(async () => { throw { status: 401 }; }, fence, () => denied++).list(sampleEnterpriseId, 1, 20));
  assert.equal(denied, 1); assert.throws(() => fence.begin());
});
test("real serialized queued/running/failed/refused statuses never manufacture answers", async () => {
  for (const status of ["queued", "running", "failed", "refused"]) {
    const value = JSON.parse(JSON.stringify(await sampleService({ async readQuestion() { return sampleQuestion(status); } }).read(sampleRequest(), sampleQuestionId, { enterpriseId: sampleEnterpriseId })));
    const f = await prepared({ read: async () => value }); await f.c.open(sampleQuestionId);
    assert.equal(f.c.getSnapshot().result.question.answer, null); assert.doesNotMatch(html(f), /请核实交付周期。/);
    assert.match(html(f), { queued: /问题已排队/, running: /正在处理/, failed: /处理失败/, refused: /资料不足/ }[status]);
  }
});
test("server-only selected publication binding rejects withdrawn/replaced/foreign and unbound evidence", () => {
  for (const patch of [{ status: "withdrawn" }, { current: false }, { sourceRevision: 9 }, { sourceDigest: "0".repeat(64) }]) assert.throws(() => model.source({ ...source(), ...patch }));
  assert.throws(() => model.source({ ...source(), enterpriseId: "enterprise-B" }, sampleEnterpriseId));
  assert.throws(() => model.question({ ...question(), source: { ...source(), id: "7415dc11-784d-40dc-9006-333333333333" } }, undefined, source()));
  assert.throws(() => model.question({ ...question(), question: { ...question().question, citations: [{ ...question().question.citations[0], updatedAt: "2026-12-01T00:00:00.000Z" }] } }));
});
test("submit sends publicationId only with trim+NFKC and preserves unknown retry key and input", async () => {
  const calls = [], f = await prepared({ submit: async input => { calls.push(input); throw { status: 503 }; } });
  f.c.setQuery("　Ａ？　"); await f.c.submit(); f.c.setQuery(" A? "); await f.c.submit();
  assert.equal(f.c.getSnapshot().query, " A? "); assert.equal(calls[0].question, "A?"); assert.equal(calls[0].publicationId, source().id);
  assert.equal(calls[0].sourceRevision, undefined); assert.equal(calls[0].content, undefined); assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey);
  f.c.setQuery("新问题"); await f.c.submit(); assert.notEqual(calls[2].idempotencyKey, calls[1].idempotencyKey);
  assert.match(html(f), /提交结果可能尚未确认/);
});
test("409 preserves input and blocks retry until explicit directory reload and re-selection", async () => {
  let count = 0; const f = await prepared({ submit: async () => { count++; throw { status: 409 }; } });
  await f.c.submit(); const s = f.c.getSnapshot();
  assert.equal(s.query, "需要核实什么？"); assert.equal(s.result, null); assert.equal(s.history, null); assert.equal(s.selected, null); assert.equal(s.conflict, true);
  await f.c.submit(); assert.equal(count, 1); await f.c.loadSources(); assert.equal(f.c.getSnapshot().selected, null);
  f.c.selectSource(source().id); await f.c.submit(); assert.equal(count, 2);
});
test("withdraw/delete/retention/revocation purges cached source, answer, history and downloads", async () => {
  for (const status of [401, 403, 404, 409, 410]) {
    const f = await prepared({ source: async () => { throw { status }; } }); await f.c.submit(); await f.c.openSource();
    assert.equal(f.c.getSnapshot().result, null); assert.equal(f.c.getSnapshot().history, null); assert.equal(f.c.getSnapshot().original, null);
    assert.equal(f.c.getSnapshot().denied, [401, 403].includes(status)); assert.doesNotMatch(html(f), /请核实交付周期。/);
  }
});
test("identity disposal aborts and ignores late submit/source/export; no old Blob sink", async () => {
  for (const kind of ["submit", "source", "exportQuestion"]) {
    const wait = deferred(), calls = [], f = await prepared({ [kind]: async (...args) => { calls.push(args); return wait.promise; } }, { onExport: () => assert.fail("old export must never deliver") });
    if (kind !== "submit") await f.c.submit();
    const active = kind === "submit" ? f.c.submit() : kind === "source" ? f.c.openSource() : f.c.exportQuestion();
    f.c.dispose(); assert.equal(calls[0].at(-1).aborted, true);
    wait.resolve(kind === "submit" ? question() : kind === "source" ? original() : exported()); await active;
    assert.equal(f.c.getSnapshot().result, null); assert.equal(f.c.getSnapshot().original, null); assert.equal(f.c.getSnapshot().query, "");
  }
});
test("StrictMode lifecycle cannot let old startup load history or cancel current requests", async () => {
  const old = deferred(), current = deferred(); let calls = 0, history = 0;
  const f = fixture({ sources: () => (++calls === 1 ? old.promise : current.promise), list: async () => { history++; return copy(wire.history); } });
  const first = f.c.start(); f.c.dispose(); const second = f.c.start(); old.resolve(copy(wire.sources)); await first;
  assert.equal(history, 0); assert.equal(f.c.getSnapshot().busy, "sources"); current.resolve(copy(wire.sources)); await second; assert.equal(history, 1);
});
test("history restores on fresh controller without resubmitting, always requests pageSize20", async () => {
  let submissions = 0; const calls = [];
  const patch = { sources: async (_e, page, size) => { calls.push(["source", page, size]); return copy(page === 1 ? wire.sources : wire.sourcePage2); },
    list: async (_e, page, size) => { calls.push(["history", page, size]); return copy(page === 1 ? wire.history : wire.sourcePage2); },
    submit: async () => { submissions++; return question(); } };
  const first = await prepared(patch); first.c.dispose(); const next = fixture(patch); await next.c.start();
  assert.equal(next.c.getSnapshot().history.items[0].question.id, sampleQuestionId); await next.c.open(sampleQuestionId);
  await next.c.loadSources(2); assert.equal(next.c.getSnapshot().sources.page, 2); await next.c.loadHistory(2);
  assert.equal(next.c.getSnapshot().history.page, 2); assert.equal(submissions, 0); assert.ok(calls.every(c => c[2] === 20));
});
test("published immutable checksum and exact UTF16 evidence are checked, original export receipt is one-use", async () => {
  const f = await prepared(); await f.c.submit(); await f.c.openSource(); assert.equal(f.c.getSnapshot().original.original.sourceState, "PUBLISHED_VERSION");
  await assert.rejects(model.original({ ...original(), original: { ...original().original, content: "different" } }, question(), new AbortController().signal));
  await assert.rejects(model.original({ ...original(), original: { ...original().original, sourceState: "CURRENT" } }, question(), new AbortController().signal));
  const fence = new SideEffectFence(); fence.activate(); let delivered = 0; const data = fence.issue(exported(), fence.begin());
  const e = await prepared({ exportQuestion: async () => data }, { onExport: value => fence.deliver(value, () => delivered++) });
  await e.c.submit(); await e.c.exportQuestion(); assert.equal(delivered, 1); assert.throws(() => fence.deliver(data, () => {}));
});
test("unconnected/readonly/no identity disables actions; text rendering escapes HTML and 390px layout is scoped", async () => {
  let calls = 0; const f = fixture({ submit: async () => { calls++; return question(); } }, { permissions: { view: true, operate: false, export: false } });
  await f.c.start(); f.c.selectSource(source().id); f.c.setQuery("blocked"); await f.c.submit(); await f.c.exportQuestion(); assert.equal(calls, 0);
  assert.match(html(f), /当前为只读模式/); assert.doesNotMatch(html(f), /按当前权限取回 JSON/);
  const missing = renderToStaticMarkup(React.createElement(SharedKnowledgeQuestionsPanel, { ...f.props, api: null }));
  assert.match(missing, /问答服务尚未接通/); assert.doesNotMatch(missing, /<button(?![^>]*(?:disabled|role="tab"))[^>]*>/);
  assert.match(renderToStaticMarkup(React.createElement(SharedKnowledgeQuestionsPanel, { ...f.props, memberId: "" })), /当前身份没有共享知识访问权限/);
  const safe = await prepared({ read: async () => ({ ...question(), question: { ...question().question, answer: '<script>alert("x")</script>' } }) });
  await safe.c.open(sampleQuestionId); assert.ok(html(safe).includes("&lt;script&gt;")); assert.ok(!html(safe).includes('<script>alert("x")'));
  assert.match(html(safe), /label for="shared-knowledge-questions-question"/);
  assert.match(readFileSync(new URL("./styles.module.css", import.meta.url), "utf8"), /max-width: 800px/);
});

test("a question opened from a publication cannot change source or open unrelated history", async () => {
  const selected = source(), calls = [];
  const f = fixture({
    sources: async () => assert.fail("unexpected catalog load"),
    list: async () => assert.fail("unexpected history load"),
    read: async () => assert.fail("unrelated question was loaded"),
    submit: async body => { calls.push(body); return question(); },
  }, { fixedSource: selected });
  await f.c.start();
  await f.c.loadSources(2);
  await f.c.loadHistory(2);
  f.c.selectSource("other-publication");
  await f.c.open("other-question");
  assert.equal(f.c.getSnapshot().selected.id, selected.id);
  assert.equal(f.c.getSnapshot().selected.sourceRevision, selected.sourceRevision);
  assert.doesNotMatch(html(f), /id="shared-knowledge-questions-source"|本人共享问答历史/);
  f.c.setQuery("需要核实什么？");
  await f.c.submit();
  assert.equal(calls[0].publicationId, selected.id);
  assert.equal(f.c.getSnapshot().result.source.id, selected.id);
});
