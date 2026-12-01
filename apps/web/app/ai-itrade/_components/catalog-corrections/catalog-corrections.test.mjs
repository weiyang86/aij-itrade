import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../../../../../../apps/api/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { CatalogCorrectionsView, CatalogCorrectionsPanel } = require("./panel.tsx");
const { createCatalogCorrectionsController } = require("./state.ts");
const { createCatalogCorrectionsApi } = require("./api.ts");
const { decodeCorrectionDetail, decodeCorrectionResult, decodeCorrectionSource } = require("./decoder.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { correctionProducerSample, correctionInput } = require("../../../../../../apps/api/src/plugins/ai-itrade/catalog-corrections/test-fixture.ts");
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function client(p, overrides = {}, patch = {}) {
  const props = { rowId: p.before.row.rowId, enterprise: { id: "enterprise-A", name: "合成企业A" }, sessionKey: "session-A", enabled: true,
    permissions: { view: true, manage: true, operate: true }, api: { detail: async () => p.before, correct: async () => p.result, source: async () => p.source, ...overrides }, ...patch };
  return { props, c: createCatalogCorrectionsController({ ...props, enterpriseId: props.enterprise.id, requestKey: () => "stable-correction-1" }) };
}
const html = f => renderToStaticMarkup(React.createElement(CatalogCorrectionsView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
const draft = () => { const { documentCode, title, content } = correctionInput(); return { documentCode, title, content }; };
const submit = async c => { c.requestSubmit(); await c.submit(); };
test("client consumes actual service production serializer JSON and strictly rejects extra/contradictory DTO fields", async () => {
  const p = await correctionProducerSample();
  assert.equal(decodeCorrectionDetail(p.before).originalInputAvailable, false); assert.equal(decodeCorrectionResult(p.result).resolved, true);
  assert.equal((await decodeCorrectionSource(p.source, { rowId: p.before.row.rowId, batchId: p.before.row.batchId, attempt: p.result.attempts[0] })).content, correctionInput().content);
  for (const patch of [{ secret: "leak" }, { originalInputAvailable: true }, { maxAttempts: 4 }, { resolved: false }, { attempts: [{ ...p.result.attempts[0], attemptNumber: 2 }] },
    { attempts: [{ ...p.result.attempts[0], checksum: null }] }, { attempts: [{ ...p.result.attempts[0], idempotencyKey: "leak" }] }]) assert.throws(() => decodeCorrectionResult({ ...p.result, ...patch }));
  await assert.rejects(decodeCorrectionSource({ ...p.source, content: "tampered" }, { rowId: p.before.row.rowId, batchId: p.before.row.batchId, attempt: p.result.attempts[0] }));
  await assert.rejects(decodeCorrectionSource({ ...p.source, attemptId: "other" }, { rowId: p.before.row.rowId, batchId: p.before.row.batchId, attempt: p.result.attempts[0] }));
});
test("SDK uses frozen C1 paths/body and original fence, no-store and AbortSignal", async () => {
  const p = await correctionProducerSample(), calls = [], fence = new SideEffectFence(); fence.activate(); const signal = new AbortController().signal;
  const api = createCatalogCorrectionsApi(async (url, init) => { calls.push([url, init]); return init.method === "POST" ? p.result : url.includes("/source?") ? p.source : p.before; }, fence);
  await api.detail("enterprise A", p.before.row.rowId, signal);
  await api.correct("enterprise-A", p.before.row.rowId, { ...draft(), memberId: "forged" }, "key", 0, signal);
  await api.source("enterprise A", "row /?", "attempt /?", signal);
  assert.deepEqual(JSON.parse(calls[1][1].body), { enterpriseId: "enterprise-A", idempotencyKey: "key", expectedAttempt: 0, ...draft() });
  assert.match(calls[2][0], /rows\/row%20%2F%3F\/attempts\/attempt%20%2F%3F\/source\?enterpriseId=enterprise\+A$/);
  calls.forEach(([, init]) => { assert.equal(init.cache, "no-store"); assert.equal(init.signal, signal); });
});
test("explicit confirmation gates POST; unknown result preserves exact input/key and only manual retry sends", async () => {
  const p = await correctionProducerSample(), calls = []; let n = 0;
  const f = client(p, { correct: async (...args) => { calls.push(args); if (++n === 1) throw new Error("network"); return p.result; } });
  await f.c.start(); f.c.changeDraft(draft()); await f.c.submit(); assert.equal(calls.length, 0);
  await submit(f.c); assert.equal(calls.length, 1); assert.deepEqual(f.c.getSnapshot().draft, draft());
  f.c.changeDraft({ content: "changed" }); assert.deepEqual(f.c.getSnapshot().draft, draft());
  await submit(f.c); assert.deepEqual(calls[0].slice(0, 5), calls[1].slice(0, 5)); assert.equal(f.c.getSnapshot().detail.resolved, true);
});
test("saved business failure retains editable draft and updated history/CAS", async () => {
  const p = await correctionProducerSample(); const a = { ...p.result.attempts[0], status: "failed", documentId: null, revision: null, checksum: null, errorCode: "INVALID_DOCUMENT_FIELDS" };
  const f = client(p, { correct: async () => ({ ...p.result, resolved: false, attempts: [a] }) });
  await f.c.start(); f.c.changeDraft(draft()); await submit(f.c); assert.deepEqual(f.c.getSnapshot().draft, draft()); assert.equal(f.c.getSnapshot().binding, null);
  f.c.changeDraft({ title: "fixed again" }); assert.equal(f.c.getSnapshot().draft.title, "fixed again"); assert.equal(f.c.getSnapshot().detail.attempts.length, 1);
});
test("disposed identity and hidden page clear drafts/history and discard delayed source or detail responses", async () => {
  const p = await correctionProducerSample(), wait = deferred(), f = client(p, { detail: () => wait.promise }); const load = f.c.start();
  f.c.dispose(); wait.resolve(p.before); await load; assert.equal(f.c.getSnapshot().detail, null);
  const late = deferred(), g = client(p, { detail: async () => { const detail = { ...p.result }; delete detail.idempotentReplay; return detail; }, source: () => late.promise });
  await g.c.start(); const source = g.c.source(p.result.attempts[0].id); g.c.clearPrivate(); late.resolve(p.source); await source;
  assert.equal(g.c.getSnapshot().source, null); assert.equal(g.c.getSnapshot().detail, null); assert.equal(g.c.getSnapshot().draft.content, "");
});
test("current 403 clears private state; stale 401 never invalidates the next host identity", async () => {
  const p = await correctionProducerSample(), f = client(p, { correct: async () => { throw { status: 403 }; } });
  await f.c.start(); f.c.changeDraft(draft()); await submit(f.c); assert.equal(f.c.getSnapshot().denied, true); assert.equal(f.c.getSnapshot().draft.content, "");
  const fence = new SideEffectFence(); fence.activate(); const wait = deferred(); let denied = 0;
  const api = createCatalogCorrectionsApi(() => wait.promise, fence, () => denied++), old = api.detail("enterprise-A", "old");
  fence.invalidate(); fence.activate(); wait.reject({ status: 401 }); await assert.rejects(old, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0);
});
test("UI explicitly requires refill; disabled/read-only/no selection cannot POST", async () => {
  const p = await correctionProducerSample(), f = client(p); await f.c.start(); assert.match(html(f), /没有保存输入正文，请重新填写/); assert.match(html(f), /尚未提交修正尝试/);
  const closed = client(p, {}, { enabled: false }); await closed.c.start(); assert.match(html(closed), /导入修正尚未开放/); assert.equal(closed.c.getSnapshot().detail, null);
  const read = client(p, {}, { permissions: { view: true, manage: true, operate: false } }); await read.c.start(); read.c.changeDraft(draft()); await submit(read.c); assert.equal(read.c.getSnapshot().binding, null); assert.match(html(read), /当前为只读访问/);
  assert.match(renderToStaticMarkup(React.createElement(CatalogCorrectionsPanel, { ...f.props, rowId: null })), /选择本人字段无效的行/);
  await f.c.source("unknown"); assert.equal(f.c.getSnapshot().source, null);
});
