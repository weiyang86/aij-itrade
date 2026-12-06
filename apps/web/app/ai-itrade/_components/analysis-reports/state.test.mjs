import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { apiDouble, deferred, detail, empty, page, word } from "./test-fixtures.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
const { createDecisionController } = require("./state.ts");
const { validateDecision, validateDecisionPage, validateDecisionWord, sameSnapshot } = require("./model.ts");
const permissions = { operate: true, export: true, execute: true, readRun: true };
const key = "b44-synthetic-request-key-0001";
const setup = (api = apiDouble(), patch = {}) => createDecisionController({ api, enterpriseId: "enterprise-A", synthetic: true, days: 30,
  permissions, requestKey: () => key, ...patch });

test("strict decision response keeps all eight independent metrics and nullable manual lead lineage", () => {
  const d = detail(); assert.equal(validateDecision(d, "enterprise-A", true), d);
  assert.equal(d.snapshot.sources[1].publicationId, null);
  assert.equal(d.answer.observations.length, 8);
  for (const mutate of [
    d => { d.question.questionId = "q1"; }, d => { d.question.days = 90; }, d => { d.question.enterpriseId = "other"; },
    d => { d.question.extra = true; }, d => { d.question.updatedAt = "invalid"; }, d => { d.snapshot.asOf = "2026-11-28T00:00:00.000Z"; },
    d => { d.snapshot.synthetic = false; }, d => { d.snapshot.metrics.pop(); }, d => { d.snapshot.metrics[7].id = d.snapshot.metrics[0].id; },
    d => { d.snapshot.metrics[7].value = null; d.snapshot.metrics[7].status = "unavailable"; },
    d => { d.snapshot.metrics[0].value = -1; }, d => { d.snapshot.sourceRecordIds = []; },
    d => { d.snapshot.sources[1].href = "https://example.test/private"; }, d => { d.snapshot.sources[1].status = "made-up"; },
    d => { d.snapshot.sources[1].campaignId = ""; }, d => { d.snapshot.sources[1].extra = "unrecognized"; },
    d => { d.answer.observations[7].value++; }, d => { d.answer.observations[7].metricId = "marketing-tasks"; },
    d => { d.answer.observations.pop(); }, d => { d.answer.nextChecks.push(d.answer.nextChecks[0]); },
    d => { d.answer.nextChecks[0].metricId = "revenue"; }, d => { d.answer.summary = "增加了999个客户"; },
    d => { d.question.status = "running"; }, d => { d.answer.observations[0].extra = true; },
  ]) { const bad = structuredClone(d); mutate(bad); assert.throws(() => validateDecision(bad, "enterprise-A", true)); }
  const publication = structuredClone(d); publication.snapshot.sources[1].kind = "publication"; publication.snapshot.sources[1].metricId = "publication-records";
  assert.throws(() => validateDecision(publication, "enterprise-A", true));
});

test("empty, failed and queued have honest answer/run states; history rejects old question types and foreign scope", () => {
  assert.equal(validateDecision(empty(), "enterprise-A", true).question.runId, null);
  const emptyWithAI = empty(); emptyWithAI.answer = detail().answer;
  assert.throws(() => validateDecision(emptyWithAI, "enterprise-A", true));
  const badEmpty = empty(); badEmpty.question.runId = "run-hidden"; assert.throws(() => validateDecision(badEmpty, "enterprise-A", true));
  for (const status of ["queued", "running", "failed"]) {
    const d = detail(); d.question.status = status; d.answer = null; assert.equal(validateDecision(d, "enterprise-A", true), d);
  }
  const history = page(); assert.equal(validateDecisionPage(history, "enterprise-A", 1), history);
  for (const mutate of [p => { p.items[0].questionId = "q1"; }, p => { p.items[0].enterpriseId = "other"; }, p => { p.items.push(p.items[0]); },
    p => { p.page = 2; }, p => { p.pageSize = 100; }, p => { p.total = 0; }]) {
    const bad = structuredClone(history); mutate(bad); assert.throws(() => validateDecisionPage(bad, "enterprise-A", 1));
  }
});

test("only explicit submit creates; duplicate submit, history, range, refresh and download do not add requests", async () => {
  const calls = [], pending = deferred(), received = [], file = word();
  const api = apiDouble({ create: (input, signal) => { calls.push(["create", input, signal]); return pending.promise; },
    refresh: async (e, id) => { calls.push(["refresh", e, id]); return detail(); }, word: async (e, id) => { calls.push(["word", e, id]); return file; } });
  const c = setup(api, { onDownload: f => received.push(f) });
  await c.start(); c.selectDays(7); c.selectDays(30); await c.open("decision-7"); await c.page();
  assert.equal(calls.length, 0);
  const first = c.submit(); await c.submit(); assert.equal(calls.filter(x => x[0] === "create").length, 1);
  pending.resolve(detail()); await first; await c.refresh(); await c.download();
  assert.equal(calls.filter(x => x[0] === "create").length, 1);
  assert.deepEqual(calls.find(x => x[0] === "create")[1], { enterpriseId: "enterprise-A", days: 30, requestKey: key });
  assert.deepEqual(calls.find(x => x[0] === "refresh").slice(1), ["enterprise-A", "decision-30"]);
  assert.deepEqual(received, [file]); assert.equal(received[0], file);
});

test("network uncertainty and period switches retain each original request key until explicit prepareNew", async () => {
  const inputs = [], delayed = deferred(); let keys = 0;
  const c = setup(apiDouble({ create: input => { inputs.push(input); return inputs.length === 1 ? delayed.promise : Promise.reject({ status: 503 }); } }), { requestKey: () => `b44-request-${String(++keys).padStart(10, "0")}` });
  const old = c.submit(); const binding = c.getSnapshot().binding;
  c.selectDays(7); assert.equal(c.getSnapshot().detail, null); await c.submit();
  c.selectDays(30); assert.equal(c.getSnapshot().binding.requestKey, binding.requestKey);
  delayed.resolve(detail()); await old; assert.equal(c.getSnapshot().detail, null);
  await c.submit(); assert.equal(inputs[2].requestKey, inputs[0].requestKey); assert.equal(keys, 2);
  c.prepareNew(); assert.equal(c.getSnapshot().binding, null); await c.submit(); assert.equal(keys, 3);
});

test("history uses saved period and original scope for download, never current period statistics", async () => {
  const calls = [], file = word("decision-7"); const c = setup(apiDouble({ word: async (...args) => { calls.push(args); return file; } }), { onDownload: f => assert.equal(f, file) });
  await c.start(); await c.open("decision-7"); assert.equal(c.getSnapshot().days, 30); assert.equal(c.getSnapshot().detail.snapshot.days, 7);
  await c.download(); assert.deepEqual(calls[0].slice(0, 2), ["enterprise-A", "decision-7"]);
  const forged = detail(30); const wrong = setup(apiDouble({ detail: async () => forged })); await wrong.start(); await wrong.open("decision-7");
  assert.equal(wrong.getSnapshot().detail, null); assert.ok(wrong.getSnapshot().error);
});

test("original Run and saved snapshot cannot change on refresh", async () => {
  for (const mutate of [d => { d.question.runId = "replacement-run"; }, d => { d.snapshot.metrics[0].value++; d.answer.observations[0].value++; },
    d => { d.snapshot.recordVisibility = "enterprise"; }, d => { d.question.id = "other"; }]) {
    const replacement = detail(); mutate(replacement);
    const c = setup(apiDouble({ refresh: async () => replacement })); await c.submit(); const original = c.getSnapshot().detail;
    await c.refresh(); assert.equal(c.getSnapshot().detail, original); assert.ok(c.getSnapshot().error);
  }
  const a = detail().snapshot, b = { ...a, metrics: a.metrics.map(m => Object.fromEntries(Object.entries(m).reverse())) };
  assert.equal(sameSnapshot(a, b), true);
});

test("scope changes and disposal fence late create/detail/denial/download even when transport ignores abort", async () => {
  for (const reject of [false, true]) {
    const waiting = deferred(), c = setup(apiDouble({ create: () => waiting.promise }));
    const old = c.submit(); c.selectDays(7);
    if (reject) waiting.reject({ status: 403 }); else waiting.resolve(detail()); await old;
    assert.equal(c.getSnapshot().denied, false); assert.equal(c.getSnapshot().detail, null); assert.equal(c.getSnapshot().days, 7);
  }
  const waiting = deferred(), calls = [], c = setup(apiDouble({ word: () => waiting.promise }), { onDownload: f => calls.push(f) });
  await c.start(); await c.open("decision-30"); const old = c.download(); await c.open("decision-7"); waiting.resolve(word()); await old;
  assert.equal(calls.length, 0); assert.equal(c.getSnapshot().detail.question.id, "decision-7");
  const oldDetail = deferred(), d = setup(apiDouble({ detail: () => oldDetail.promise })); await d.start(); const pending = d.open("decision-30");
  d.dispose(); oldDetail.reject({ status: 401 }); await pending; assert.equal(d.getSnapshot().denied, false); assert.equal(d.getSnapshot().history, null);
});

test("current 403 clears all saved results, history and request bindings; permission gates stay local", async () => {
  const c = setup(apiDouble({ word: async () => { throw { status: 403 }; } }), { onDownload: () => assert.fail("denied download") });
  await c.start(); await c.submit(); await c.download(); const state = c.getSnapshot();
  assert.equal(state.denied, true); for (const k of ["detail", "history", "binding", "pending"]) assert.equal(state[k], null);
  await c.submit(); await c.start(); assert.equal(c.getSnapshot().denied, true);
  for (const permission of ["operate", "execute", "readRun"]) {
    const gated = setup(apiDouble({ create: async () => assert.fail("unauthorized create") }), { permissions: { ...permissions, [permission]: false } });
    await gated.start(); await gated.submit(); assert.equal(gated.getSnapshot().binding, null);
  }
  const noExport = setup(apiDouble({ word: async () => assert.fail("unauthorized word") }), { permissions: { ...permissions, export: false }, onDownload: () => assert.fail() });
  await noExport.submit(); await noExport.download();
});

test("Word delivery rejects wrong saved id, MIME, empty and oversized files without replacing the one-use receipt", async () => {
  assert.equal(validateDecisionWord(word(), "decision-30").originalName, "analysis-decision-decision-30.docx");
  for (const bad of [word("other"), { ...word(), blob: new Blob(["html"], { type: "text/html" }) },
    { ...word(), blob: new Blob([], { type: word().blob.type }) }, { ...word(), blob: new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: word().blob.type }) }]) {
    assert.throws(() => validateDecisionWord(bad, "decision-30"));
    const c = setup(apiDouble({ word: async () => bad }), { onDownload: () => assert.fail("invalid file escaped") });
    await c.submit(); await c.download(); assert.ok(c.getSnapshot().error);
  }
});

test("API replacement and current cancellation discard pending bytes while retaining recovery binding", async () => {
  const waiting = deferred(), delivered = [], c = setup(apiDouble({ word: () => waiting.promise }), { onDownload: f => delivered.push(f) });
  await c.submit(); const pending = c.download(); const requestKey = c.getSnapshot().binding.requestKey;
  c.setApi(apiDouble()); waiting.resolve(word()); await pending;
  assert.equal(delivered.length, 0); assert.equal(c.getSnapshot().detail, null); assert.equal(c.getSnapshot().binding.requestKey, requestKey);
  const cancelled = setup(apiDouble({ create: async () => { throw { code: "UI_RESPONSE_STALE" }; } }));
  await cancelled.submit(); assert.equal(cancelled.getSnapshot().pending, null); assert.equal(cancelled.getSnapshot().binding.requestKey, key);
});
