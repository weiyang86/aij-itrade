import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { TradeNewsView, TradeNewsPanel } = require("./panel.tsx");
const { createTradeNewsController } = require("./state.ts"), { createTradeNewsApi } = require("./api.ts");
const model = require("./model.ts"), { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const did = "cnewsdocument000000000001", qid = "cnewsquestion000000000001", stamp = "2026-11-30T00:00:00.000Z";
const content = "合成设备资料：交付周期需要人工核实。";
const source = (category = "newspaper") => ({ sourceDocumentId: did, sourceRevision: 2, category, sampleDate: "2026-11-30",
  documentCode: "synthetic-news", title: "合成资讯", updatedAt: stamp, synthetic: true });
const evidence = () => ({ documentId: did, documentCode: "synthetic-news", title: "合成资讯", updatedAt: stamp, excerpt: content,
  evidenceCoverage: 1, locations: [{ start: 0, end: content.length, text: content }] });
const question = (status = "answered", category = "newspaper") => ({ source: source(category), query: "需要核实什么？", question: {
  id: qid, status, answer: status === "answered" ? "请核实交付周期。" : null, citations: status === "refused" ? [] : [evidence()],
  refusalCode: status === "refused" ? "INSUFFICIENT_EVIDENCE" : null, failureCode: null, idempotentReplay: false, createdAt: stamp, updatedAt: stamp,
  runtime: { runId: "original-run-001", status: status === "queued" ? "queued" : status === "running" ? "running" : "succeeded", promptVersion: "original-prompt/v1" } } });
const original = () => ({ source: source(), original: { ...evidence(), questionId: qid, content, checksum: createHash("sha256").update(content).digest("hex"), sourceState: "CURRENT" } });
const exported = () => ({ format: "ai-itrade-trade-news/v1", enterpriseId: "enterprise-A", exportedAt: stamp, source: source(), questionId: qid,
  question: "需要核实什么？", status: "answered", answer: "请核实交付周期。", citations: [evidence()], createdAt: stamp });
const page = (items, n = 1) => ({ items, total: items.length, page: n, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { resolve, reject, promise }; };
function fixture(patch = {}, propsPatch = {}) {
  const api = { sources: async (_e, category) => page([source(category)]), submit: async () => question(), list: async () => page([]),
    read: async () => question(), source: async () => original(), exportQuestion: async () => exported(), ...patch };
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, memberId: "member-A", sessionKey: "session-A",
    permissions: { view: true, operate: true, export: true }, ...propsPatch };
  let count = 0;
  const c = createTradeNewsController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => `request-${++count}` });
  return { props, c };
}
async function prepared(patch = {}, propsPatch = {}) {
  const f = fixture(patch, propsPatch); await f.c.start(); f.c.selectSource(`${did}:2`); f.c.setQuery("需要核实什么？"); return f;
}
const html = f => renderToStaticMarkup(React.createElement(TradeNewsView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));

test("API maps six exact endpoints, safe IDs, strict body allowlist, no-store and original abort signal", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createTradeNewsApi(async (...args) => { calls.push(args); return {}; }, fence), signal = new AbortController().signal;
  await api.sources("enterprise A", "policy", 2, 20, signal);
  await api.submit({ enterpriseId: "enterprise A", sourceDocumentId: did, sourceRevision: 2, question: "问题", idempotencyKey: "key", workspaceId: "forged", category: "forged" }, signal);
  await api.list("enterprise A", 1, 20, signal); await api.read("enterprise A", "id /?", signal);
  await api.source("enterprise A", qid, signal); await api.exportQuestion("enterprise A", qid, signal);
  assert.match(calls[0][0], /sources\?enterpriseId=enterprise\+A&category=policy&page=2&pageSize=20$/);
  assert.deepEqual(JSON.parse(calls[1][1].body), { enterpriseId: "enterprise A", sourceDocumentId: did, sourceRevision: 2, question: "问题", idempotencyKey: "key" });
  assert.match(calls[3][0], /questions\/id%20%2F%3F\?/); assert.match(calls[4][0], /\/source\?/); assert.match(calls[5][0], /\/export\?/);
  for (const [, init] of calls) { assert.equal(init.signal, signal); assert.equal(init.cache, "no-store"); assert.equal(init.workspaceId, undefined); }
});
test("original fence cancels old successful response and old denial without invalidating new identity", async () => {
  for (const denied of [false, true]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let deniedCalls = 0;
    const api = createTradeNewsApi(() => wait.promise, fence, () => deniedCalls++), promise = api.list("enterprise-A", 1, 20);
    fence.invalidate(); fence.activate(); if (denied) wait.reject({ status: 403 }); else wait.resolve(page([]));
    await assert.rejects(promise, e => e.code === "UI_RESPONSE_STALE"); assert.equal(deniedCalls, 0); assert.doesNotThrow(() => fence.begin());
  }
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  await assert.rejects(createTradeNewsApi(async () => { throw { status: 401 }; }, fence, () => denied++).list("e", 1, 20));
  assert.equal(denied, 1); assert.throws(() => fence.begin());
});
test("real queued/running/failed/refused states never fabricate answers, wrong source evidence is rejected", () => {
  for (const status of ["queued", "running", "failed", "refused"]) assert.equal(model.question(question(status)).question.answer, null);
  assert.throws(() => model.question({ ...question("running"), question: { ...question("running").question, answer: "fake" } }));
  assert.throws(() => model.question({ ...question(), question: { ...question().question, citations: [{ ...evidence(), documentId: "cotherdocument0000000001" }] } }));
  assert.throws(() => model.source({ ...source(), sampleDate: "2026-02-30" }));
  assert.throws(() => model.source({ ...source(), synthetic: false }));
});
test("select category loads exact server directory and sends exact saved source revision", async () => {
  const calls = []; const f = await prepared({ submit: async input => { calls.push(input); return question("queued", "policy"); } });
  await f.c.chooseCategory("policy"); assert.equal(f.c.getSnapshot().selected, null);
  f.c.selectSource(`${did}:2`); await f.c.submit();
  assert.equal(calls[0].sourceRevision, 2); assert.equal(calls[0].sourceDocumentId, did); assert.equal(calls[0].category, undefined);
  assert.equal(f.c.getSnapshot().result.question.status, "queued"); assert.match(html(f), /问题已排队/);
});
test("unknown submission outcome retains input and retries same idempotency key; edited input gets a new key", async () => {
  const calls = []; const f = await prepared({ submit: async input => { calls.push(input); throw { status: 503 }; } });
  await f.c.submit(); await f.c.submit(); assert.equal(f.c.getSnapshot().query, "需要核实什么？");
  assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey); f.c.setQuery("新问题"); await f.c.submit();
  assert.notEqual(calls[2].idempotencyKey, calls[1].idempotencyKey); assert.equal(f.c.getSnapshot().result, null);
});
test("409 preserves input, purges stale source/result/history and blocks until explicit reload plus re-selection", async () => {
  let count = 0; const f = await prepared({ submit: async () => { count++; throw { status: 409 }; } });
  await f.c.submit(); const state = f.c.getSnapshot();
  assert.equal(state.query, "需要核实什么？"); assert.equal(state.result, null); assert.equal(state.history, null); assert.equal(state.selected, null); assert.equal(state.conflict, true);
  await f.c.submit(); assert.equal(count, 1); await f.c.loadSources(); assert.equal(f.c.getSnapshot().selected, null);
  f.c.selectSource(`${did}:2`); await f.c.submit(); assert.equal(count, 2); assert.match(html(f), /来源版本已变化或请求键/);
});
test("source deletion/disable 404, retention 410 and member/query revocation 403 purge protected content", async () => {
  for (const status of [404, 410, 403]) {
    const f = await prepared({ source: async () => { throw { status }; } }); await f.c.submit(); await f.c.openSource();
    assert.equal(f.c.getSnapshot().result, null); assert.equal(f.c.getSnapshot().history, null); assert.equal(f.c.getSnapshot().original, null);
    assert.equal(f.c.getSnapshot().denied, status === 403); if (status === 403) assert.equal(f.c.getSnapshot().query, "");
    assert.doesNotMatch(html(f), /请核实交付周期。/);
  }
});
test("dispose/enterprise identity change cancels request and ignores late response, source and export", async () => {
  for (const kind of ["submit", "source", "exportQuestion"]) {
    const wait = deferred(), calls = [], f = await prepared({ [kind]: async (...args) => { calls.push(args); return wait.promise; } }, { onExport: () => assert.fail("old export must never deliver") });
    if (kind !== "submit") await f.c.submit();
    const active = kind === "submit" ? f.c.submit() : kind === "source" ? f.c.openSource() : f.c.exportQuestion();
    f.c.dispose(); assert.equal(calls[0].at(-1).aborted, true);
    wait.resolve(kind === "submit" ? question() : kind === "source" ? original() : exported()); await active;
    assert.equal(f.c.getSnapshot().result, null); assert.equal(f.c.getSnapshot().original, null); assert.equal(f.c.getSnapshot().query, "");
  }
});
test("older startup cannot start history or cancel a new StrictMode lifecycle", async () => {
  const old = deferred(), current = deferred(); let calls = 0, history = 0;
  const f = fixture({ sources: () => (++calls === 1 ? old.promise : current.promise), list: async () => { history++; return page([]); } });
  const first = f.c.start(); f.c.dispose(); const second = f.c.start(); old.resolve(page([source()])); await first;
  assert.equal(history, 0); assert.equal(f.c.getSnapshot().busy, "sources");
  current.resolve(page([source()])); await second; assert.equal(history, 1);
});
test("source checksum and exact UTF16 positions are verified; export keeps original one-use fence receipt", async () => {
  const f = await prepared(); await f.c.submit(); await f.c.openSource(); assert.equal(f.c.getSnapshot().original.original.content, content);
  await assert.rejects(model.original({ ...original(), original: { ...original().original, checksum: "0".repeat(64) } }, question(), new AbortController().signal));
  const fence = new SideEffectFence(); fence.activate(); let delivered = 0; const data = fence.issue(exported(), fence.begin());
  const e = await prepared({ exportQuestion: async () => data }, { onExport: value => fence.deliver(value, () => delivered++) });
  await e.c.submit(); await e.c.exportQuestion(); assert.equal(delivered, 1); assert.throws(() => fence.deliver(data, () => {}));
});
test("read-only/no identity does not submit/export; pure text HTML escapes answers and retains original layout", async () => {
  let calls = 0;
  const f = fixture({ submit: async () => { calls++; return question(); } }, { permissions: { view: true, operate: false, export: false } });
  await f.c.start(); f.c.selectSource(`${did}:2`); f.c.setQuery("blocked"); await f.c.submit(); await f.c.exportQuestion(); assert.equal(calls, 0);
  assert.match(html(f), /当前为只读模式/); assert.doesNotMatch(html(f), /按当前权限取回 JSON/);
  const noIdentity = renderToStaticMarkup(React.createElement(TradeNewsPanel, { ...f.props, memberId: "" })); assert.match(noIdentity, /当前身份没有资讯资料访问权限/);
  const safe = await prepared({ read: async () => ({ ...question(), question: { ...question().question, answer: '<script>alert("x")</script>' } }) });
  await safe.c.open(qid); const rendered = html(safe); assert.ok(rendered.includes("&lt;script&gt;")); assert.ok(!rendered.includes('<script>alert("x")'));
  assert.match(rendered, /读报样例/); assert.match(rendered, /行业动态样例/); assert.match(rendered, /政策资料样例/); assert.match(rendered, /资讯问答历史/);
  assert.match(rendered, /label for="trade-news-question"/); assert.match(readFileSync(new URL("./styles.module.css", import.meta.url), "utf8"), /max-width: 800px/);
});
