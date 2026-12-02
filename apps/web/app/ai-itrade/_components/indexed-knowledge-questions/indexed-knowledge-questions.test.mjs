import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { require, producer, samples as wire } from "./test-runtime.mjs";

const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { IndexedKnowledgeQuestionsPanel, IndexedKnowledgeQuestionsView } = require("./panel.tsx");
const { createIndexedKnowledgeQuestionsController } = require("./state.ts"), { createIndexedKnowledgeQuestionsApi } = require("./api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts"), model = require("./model.ts");
const { createClientApi } = require("../../../../../../packages/sdk/src/index.ts");
const copy = v => structuredClone(v), index = () => copy(wire.indexes.items[0]), question = () => copy(wire.detail), citation = () => copy(wire.citation);
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
function fixture(patch = {}, propsPatch = {}) {
  const api = { indexes: async () => copy(wire.indexes), submit: async () => question(), list: async () => copy(wire.history), read: async () => question(), citation: async () => citation(), ...patch };
  const props = { api, enterprise: { id: producer.sampleEnterpriseId, name: "组件测试企业" }, sessionKey: "session-A", memberId: "member-A",
    permissions: { view: true, operate: true, query: true, modelExecute: true }, ...propsPatch };
  let keys = 0; const c = createIndexedKnowledgeQuestionsController({ api: props.api, enterpriseId: props.enterprise.id, permissions: props.permissions, requestKey: () => `key-${++keys}` });
  return { c, props };
}
async function prepared(patch, props) { const f = fixture(patch, props); await f.c.start(); f.c.selectIndex(index().id); f.c.setQuery("产品交付周期？"); return f; }
const html = f => renderToStaticMarkup(React.createElement(IndexedKnowledgeQuestionsView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
test("actual producer pages bind exact index/input chunks/original Run and trace in controlled UI", async () => {
  assert.equal(model.page(wire.indexPage2, 2, model.index, i => i.id).total, 1);
  assert.equal(model.question(wire.detail).mode, "chunk-lexical/v1");
  const f = await prepared(); await f.c.submit(); await f.c.openCitation(wire.citation.chunk.id);
  assert.equal(f.c.getSnapshot().citation.chunk.content, producer.sampleContent);
  assert.match(html(f), /chunk-lexical\/v1/);
  assert.match(html(f), /<dt>Run<\/dt><dd>original-run-001<\/dd>/);
  assert.match(html(f), /<dt>Trace<\/dt><dd>original-trace-001<\/dd>/);
  assert.match(html(f), /PDF 第 1 页/); assert.match(html(f), /末位不含/); assert.match(html(f), /回答引用/);
});
test("adapter rejects foreign source/chunk/index, false excerpt and UTF16 text; rebuild alone preserves old binding", () => {
  for (const patch of [q => { q.inputChunks[0].source.sourceRevision++; }, q => { q.inputChunks[0].end--; },
    q => { q.question.citations[0].locations[0].text = "伪造"; }, q => { q.question.citations[0].excerpt = "伪造"; },
    q => { q.mode = "vectors/v1"; }, q => { q.inputChunks.push(copy(q.inputChunks[0])); }]) {
    const q = question(); patch(q); assert.throws(() => model.question(q));
  }
  const q = question(); q.index.active = false; assert.equal(model.question(q).index.active, false); assert.throws(() => model.index(q.index, true));
  const c = citation(); c.chunk.content = "other"; assert.throws(() => model.citation(c, question(), c.chunk.id));
});
test("unknown submit retries preserve normalized input and request key,409 requires reload and reselect", async () => {
  const calls = [], f = await prepared({ submit: async input => { calls.push(input); throw { status: 503 }; } });
  f.c.setQuery("　Ａ？　"); await f.c.submit(); f.c.setQuery(" A? "); await f.c.submit();
  assert.equal(calls[0].query, "A?"); assert.equal(calls[0].requestKey, calls[1].requestKey); assert.equal(f.c.getSnapshot().query, " A? ");
  assert.deepEqual(Object.keys(calls[0]).sort(), ["enterpriseId", "indexId", "query", "requestKey"]);
  let count = 0; const g = await prepared({ submit: async () => { count++; throw { status: 409 }; } }); await g.c.submit();
  assert.equal(g.c.getSnapshot().query, "产品交付周期？"); assert.equal(g.c.getSnapshot().selected, null); assert.equal(g.c.getSnapshot().history, null);
  await g.c.submit(); assert.equal(count, 1); await g.c.loadIndexes(); g.c.selectIndex(index().id); await g.c.submit(); assert.equal(count, 2);
});
test("revoked/deleted/replaced/expired citation clears original answer, chunks, history and selection", async () => {
  for (const status of [401, 403, 404, 409, 410]) {
    const f = await prepared({ citation: async () => { throw { status }; } }); await f.c.submit(); await f.c.openCitation(wire.citation.chunk.id);
    const s = f.c.getSnapshot(); assert.equal(s.result, null); assert.equal(s.history, null); assert.equal(s.citation, null); assert.equal(s.selected, null);
    assert.equal(s.denied, [401, 403].includes(status)); assert.doesNotMatch(html(f), /资料说明交付周期为两周/);
  }
});
test("identity disposal and hidden lifecycle prevent late answer and citation delivery", async () => {
  for (const kind of ["submit", "citation"]) {
    const wait = deferred(), calls = [], f = await prepared({ [kind]: (...args) => { calls.push(args); return wait.promise; } });
    if (kind === "citation") await f.c.submit();
    const active = kind === "submit" ? f.c.submit() : f.c.openCitation(wire.citation.chunk.id);
    f.c.clearPrivate(); assert.equal(calls[0].at(-1).aborted, true); wait.resolve(kind === "submit" ? question() : citation()); await active;
    assert.equal(f.c.getSnapshot().result, null); assert.equal(f.c.getSnapshot().citation, null); assert.equal(f.c.getSnapshot().query, "");
  }
});
test("StrictMode old startup cannot cancel fresh lifecycle or load its history", async () => {
  const old = deferred(), current = deferred(); let calls = 0, history = 0;
  const f = fixture({ indexes: () => (++calls === 1 ? old.promise : current.promise), list: async () => { history++; return copy(wire.history); } });
  const first = f.c.start(); f.c.dispose(); const second = f.c.start(); old.resolve(copy(wire.indexes)); await first;
  assert.equal(history, 0); assert.equal(f.c.getSnapshot().busy, "indexes"); current.resolve(copy(wire.indexes)); await second; assert.equal(history, 1);
});
test("fresh history never submits; all page endpoints retain original items,total,page,pageSize", async () => {
  const calls = []; const f = fixture({ indexes: async (_e, p, size) => { calls.push([p, size]); return copy(p === 1 ? wire.indexes : wire.indexPage2); },
    list: async (_e, p, size) => { calls.push([p, size]); return copy(p === 1 ? wire.history : wire.indexPage2); }, submit: () => assert.fail("GET must not submit") });
  await f.c.start(); await f.c.open(producer.sampleQuestionId); await f.c.loadIndexes(2); await f.c.loadHistory(2);
  assert.equal(f.c.getSnapshot().history.page, 2); assert.ok(calls.every(call => call[1] === 20));
});
test("pending/refused/failed states show no accepted answer; readonly/query/model rights stay distinct", async () => {
  for (const status of ["queued", "running", "refused", "failed"]) {
    const value = JSON.parse(JSON.stringify(await producer.sampleService({ async readQuestion() { return producer.sampleQuestion(status); } }).read(producer.sampleRequest(), producer.sampleQuestionId, { enterpriseId: producer.sampleEnterpriseId })));
    const f = await prepared({ read: async () => value }); await f.c.open(producer.sampleQuestionId); assert.equal(f.c.getSnapshot().result.question.answer, null);
    assert.match(html(f), { queued: /问题已排队/, running: /正在处理/, refused: /资料不足/, failed: /处理失败/ }[status]);
  }
  for (const patch of [{ operate: false }, { modelExecute: false }, { query: false }]) {
    let submits = 0; const f = await prepared({ submit: () => { submits++; return question(); } }, { permissions: { view: true, operate: true, query: true, modelExecute: true, ...patch } });
    await f.c.submit(); assert.equal(submits, 0);
  }
  const f = fixture(); assert.match(renderToStaticMarkup(React.createElement(IndexedKnowledgeQuestionsPanel, { ...f.props, api: null })), /尚未接通/);
});
test("original SDK consumes actual success envelopes and adapter never trusts raw envelopes", async () => {
  const previous = globalThis.fetch, fence = new SideEffectFence(); fence.activate(); const requests = [];
  try {
    globalThis.fetch = async (url, init) => { requests.push([url, init]); return new Response(JSON.stringify({ success: true, data: wire.indexes, message: "ok" }), { status: 200, headers: { "content-type": "application/json" } }); };
    const api = createIndexedKnowledgeQuestionsApi(createClientApi(() => "https://test.invalid/api"), fence);
    const data = await api.indexes(producer.sampleEnterpriseId, 1, 20); assert.equal(model.page(data, 1, model.index, v => v.id).total, 1);
    assert.equal(requests[0][1].credentials, "include"); assert.equal(requests[0][1].cache, "no-store");
    globalThis.fetch = async () => new Response(JSON.stringify(wire.indexes));
    await assert.rejects(api.indexes(producer.sampleEnterpriseId, 1, 20));
  } finally { globalThis.fetch = previous; }
});
test("original fence rejects late response and old denial cannot invalidate current identity", async () => {
  const fence = new SideEffectFence(); fence.activate(); const wait = deferred(); let denied = 0;
  const api = createIndexedKnowledgeQuestionsApi(() => wait.promise, fence, () => denied++), pending = api.read("enterprise-A", producer.sampleQuestionId);
  fence.invalidate(); fence.activate(); wait.resolve(question()); await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0);
  const late = deferred(), old = createIndexedKnowledgeQuestionsApi(() => late.promise, fence, () => denied++).read("enterprise-A", producer.sampleQuestionId);
  fence.invalidate(); fence.activate(); late.resolve(Promise.reject({ status: 403 })); await assert.rejects(old); assert.doesNotThrow(() => fence.begin()); assert.equal(denied, 0);
});
test("existing knowledge CSS, labels and keyboard handler are reused; answers render as escaped text", async () => {
  const f = await prepared({ read: async () => { const q = question(); q.question.answer = '<script>alert("x")</script>'; return q; } }); await f.c.open(producer.sampleQuestionId);
  assert.match(html(f), /&lt;script&gt;/); assert.doesNotMatch(html(f), /<script>alert/); assert.match(html(f), /label for="indexed-knowledge-query"/);
  const source = readFileSync(new URL("./panel.tsx", import.meta.url), "utf8"), css = readFileSync(new URL("../shared-knowledge-questions/styles.module.css", import.meta.url), "utf8");
  assert.match(source, /event\.ctrlKey \|\| event\.metaKey/); assert.match(css, /max-width: 800px/); assert.match(css, /focus-visible/);
});
