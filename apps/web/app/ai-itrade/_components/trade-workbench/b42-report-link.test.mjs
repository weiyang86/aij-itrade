import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = {}; };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { TradeReportsSession } = require("./reports-state.ts");
const { TradeReportsView } = require("./trade-reports-panel.tsx");
const { createAnalysisController } = require("./trade-analysis/state.ts");
const { findSavedAnalysis, SAVED_ANALYSIS_PAGE_LIMIT, SAVED_ANALYSIS_DETAIL_LIMIT } = require("./trade-analysis/saved-result.ts");
const { syntheticWordSnapshot } = require("../../../../../api/src/plugins/ai-itrade/trade-reports/word-sample.ts");
const clone = value => structuredClone(value);
const page = (items, total = items.length, n = 1) => ({ items: clone(items), total, page: n, pageSize: 20 });
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
const access = { view: true, operate: true, execute: true, readRun: true };

// All data are synthetic. These tests invoke original in-memory controllers and parsers, never HTTP/PG/models.
function fixture(context) {
  const snapshot = syntheticWordSnapshot(), source = { revision: snapshot.source.sourceRevision, draft: clone(snapshot.source.draft) };
  source.draft.fields = [
    { id: "quantity", label: "数量", value: "100", provenance: "manual" },
    { id: "shipping", label: "运输", value: "海运", provenance: "manual" },
  ];
  snapshot.source.draft = clone(source.draft);
  const enterpriseId = snapshot.enterprise.id, recordId = snapshot.source.recordId;
  const value = { analysis: { id: snapshot.analysis.id, enterpriseId, recordId, sourceRevision: source.revision,
    sourceIsCurrent: true, requestedByCurrentMember: true, runId: snapshot.analysis.runId, status: "succeeded",
    promptVersion: snapshot.analysis.promptVersion, parseErrorCode: null, reviewRevision: 1,
    createdAt: snapshot.createdAt, updatedAt: snapshot.createdAt }, source: clone(source),
    suggestion: clone(snapshot.analysis.suggestion), review: clone(snapshot.analysis.review), traceId: snapshot.analysis.traceId };
  // Matches the real HTTP defect: versions use another key order at both draft and field levels.
  const versions = [{ revision: source.revision, draft: { text: source.draft.text,
    fields: source.draft.fields.map(field => ({ value: field.value, provenance: field.provenance, label: field.label, id: field.id })),
    documentType: source.draft.documentType }, createdAt: snapshot.createdAt, step: 2, actorMemberId: "synthetic-member" }];
  let rows = [value.analysis];
  const calls = [], stored = [];
  const report = () => ({ id: "synthetic-report", enterpriseId, recordId, sourceRevision: source.revision, format: "json", formatVersion: 3,
    title: snapshot.title, createdAt: snapshot.createdAt, createdBy: snapshot.createdBy, synthetic: true,
    analysisId: value.analysis.id, analysisRevision: value.review.revision, snapshot: clone({ ...snapshot, analysis: {
      ...snapshot.analysis, id: value.analysis.id, suggestion: value.suggestion, review: value.review } }) });
  const api = { list: async () => page(stored), read: async (_e, _r, id) => clone(stored.find(item => item.id === id)),
    create: async (_id, input) => { calls.push(["report", input]); const result = report(); stored.push(result); return clone(result); },
    word: async () => { calls.push(["word"]); return { originalName: "synthetic.docx", bytes: new Uint8Array([80, 75]) }; } };
  const analyses = { list: async (_e, _r, n) => { calls.push(["list", n]); return page(rows.slice((n - 1) * 20, n * 20), rows.length, n); },
    detail: async (_e, _r, id) => { calls.push(["detail", id]); return clone({ ...value, analysis: rows.find(row => row.id === id) }); },
    review: async (_r, id, input) => { calls.push(["review", id, input]); value.analysis.reviewRevision++;
      value.review = { ...input.review, revision: value.analysis.reviewRevision, confirmedBy: "synthetic-member", confirmedAt: snapshot.createdAt }; return clone(value); } };
  const downloads = [];
  const session = new TradeReportsSession(api, { versions: async () => clone(versions) }, enterpriseId, recordId,
    file => downloads.push(file), analyses, context);
  const failed = id => ({ ...clone(value.analysis), id, runId: `run-${id}`, status: "failed", reviewRevision: 0 });
  return { session, analyses, api, calls, value, versions, source, snapshot, enterpriseId, recordId, downloads, failed,
    rows: next => { rows = next; }, report, selection: () => ({ enterpriseId, recordId, sourceRevision: source.revision, analysisId: value.analysis.id }) };
}
const writes = f => f.calls.filter(call => ["report", "review"].includes(call[0]));

test("real defect shape: key order changes at draft/field levels reuse saved review and report, then download the same snapshot", async () => {
  const f = fixture();
  assert.notEqual(JSON.stringify(f.value.source.draft), JSON.stringify(f.versions[0].draft));
  assert.deepEqual(f.value.source.draft, f.versions[0].draft);
  await f.session.load(); assert.equal(f.session.snapshot().analysis.analysis.id, f.value.analysis.id);
  await f.session.save(); assert.equal(f.session.snapshot().error, "");
  assert.deepEqual(writes(f).map(call => call[0]), ["report"]);
  assert.deepEqual(writes(f)[0][1], { enterpriseId: f.enterpriseId, sourceRevision: f.source.revision, analysisId: f.value.analysis.id, analysisRevision: 1 });
  assert.deepEqual(f.session.snapshot().active.snapshot.source.draft, f.source.draft);
  await f.session.downloadWord(); assert.equal(f.downloads.length, 1);
});

test("actual content changes never reuse a saved analysis even when source revision is the same", async () => {
  for (const change of [draft => { draft.text += " "; }, draft => { draft.documentType = "contract"; },
    draft => { draft.fields[0].value = "101"; }, draft => { draft.fields[0].label = "采购数量"; },
    draft => { draft.fields[0].id = "changed"; }, draft => { draft.fields.reverse(); },
    draft => { draft.fields.pop(); }, draft => { draft.fields[0].provenance = "ai"; }]) {
    const f = fixture(); change(f.versions[0].draft);
    await f.session.load(); await f.session.save();
    assert.equal(f.session.snapshot().active, null); assert.equal(writes(f).length, 0);
    assert.match(f.session.snapshot().error, /内容不一致/);
  }
});

test("a valid result beyond twenty failed records is found without touching the failed records or creating a new run", async () => {
  const f = fixture(), failed = Array.from({ length: 20 }, (_, n) => f.failed(`failed-${n}`));
  const before = clone(failed); f.rows([...failed, f.value.analysis]);
  await f.session.load(); await f.session.save();
  assert.equal(f.session.snapshot().active.analysisId, f.value.analysis.id);
  assert.deepEqual(failed, before); assert.ok(f.calls.some(call => call[0] === "list" && call[1] === 2));
  assert.equal(f.calls.filter(call => call[0] === "detail").length, 2);
});

test("succeeded runs with missing or invalid suggestions do not mask an older valid saved result", async () => {
  for (const invalid of [value => { value.suggestion = null; }, value => { value.suggestion.items[0].quote = "虚构引用"; }]) {
    const f = fixture(), bad = clone(f.value); bad.analysis.id = "invalid-result"; bad.analysis.reviewRevision = 0; bad.review = null; invalid(bad);
    const original = f.analyses.detail; f.analyses.detail = async (...args) => args[2] === bad.analysis.id ? clone(bad) : original(...args);
    f.rows([bad.analysis, f.value.analysis]);
    await f.session.load(); await f.session.save();
    assert.equal(f.session.snapshot().active.analysisId, f.value.analysis.id); assert.equal(writes(f).length, 1);
  }
});

test("waiting, failed, uncertain, parse rejection and missing suggestion have honest distinct outcomes without writes", async () => {
  for (const [status, parseErrorCode, expected] of [[null, null, /还没有可保存/], ["queued", null, /还没有可保存/],
    ["running", null, /还没有可保存/], ["failed", null, /失败或结果尚未确认/], ["unknown", null, /失败或结果尚未确认/],
    ["succeeded", "ANALYSIS_OUTPUT_INVALID", /有效内容/], ["succeeded", null, /有效内容/]]) {
    const f = fixture(); Object.assign(f.value.analysis, { status, parseErrorCode, reviewRevision: 0, ...(status === null ? { runId: null } : {}) });
    f.value.suggestion = null; f.value.review = null;
    await f.session.load(); await f.session.save();
    assert.equal(writes(f).length, 0); assert.match(f.session.snapshot().error, expected);
  }
});

test("history reads are capped at five pages and twenty detail reads; inconsistent pages fail closed", async () => {
  const f = fixture(); f.rows(Array.from({ length: 150 }, (_, n) => f.failed(`failed-${n}`)));
  const result = await findSavedAnalysis(f.analyses, f.enterpriseId, f.recordId, f.source, () => true);
  assert.equal(result.issue, "limit"); assert.equal(f.calls.length, SAVED_ANALYSIS_PAGE_LIMIT);
  const g = fixture(); g.value.suggestion = null; g.value.review = null; g.value.analysis.reviewRevision = 0;
  g.rows(Array.from({ length: 25 }, (_, n) => ({ ...g.value.analysis, id: `empty-${n}` })));
  assert.equal((await findSavedAnalysis(g.analyses, g.enterpriseId, g.recordId, g.source, () => true)).issue, "limit");
  assert.equal(g.calls.filter(call => call[0] === "detail").length, SAVED_ANALYSIS_DETAIL_LIMIT);
  const h = fixture(); h.analyses.list = async () => page([h.value.analysis], 1, 99);
  await h.session.load(); assert.ok(h.session.snapshot().error); assert.equal(writes(h).length, 0);
});

test("cross-enterprise/document identities and changed preferred source fail without fallback or writes", async () => {
  for (const location of ["summary", "detail", "selection"]) for (const field of ["enterpriseId", "recordId"]) {
    const f = fixture();
    if (location === "summary") f.value.analysis[field] = "foreign";
    if (location === "detail") f.analyses.detail = async () => ({ ...clone(f.value), analysis: { ...f.value.analysis, [field]: "foreign" } });
    const selection = f.selection(); if (location === "selection") selection[field] = "foreign";
    const session = location === "selection" ? new TradeReportsSession(f.api, { versions: async () => f.versions }, f.enterpriseId, f.recordId, undefined, f.analyses, { selection }) : f.session;
    await session.load(); await session.save(); assert.equal(session.snapshot().active, null); assert.equal(writes(f).length, 0);
  }
  const f = fixture(); f.value.analysis.sourceRevision = 1; f.value.source.revision = 1;
  await f.session.load(); await f.session.save(); assert.equal(writes(f).length, 0); assert.match(f.session.snapshot().error, /还没有分析结果/);
});

test("the viewed historical analysis is explicitly carried into reports, without silently selecting the newest source", async () => {
  const f = fixture(); f.versions.unshift({ ...clone(f.versions[0]), revision: 3, draft: { ...clone(f.source.draft), text: "真实的新正文" } });
  const session = new TradeReportsSession(f.api, { versions: async () => f.versions }, f.enterpriseId, f.recordId, undefined, f.analyses,
    { revision: 3, selection: f.selection() });
  await session.load(); assert.equal(session.snapshot().sourceRevision, 2); assert.equal(f.calls.some(call => call[0] === "list"), false);
  await session.save(); assert.equal(session.snapshot().active.sourceRevision, 2);
  const current = new TradeReportsSession(f.api, { versions: async () => f.versions }, f.enterpriseId, f.recordId, undefined, f.analyses, { revision: 3 });
  await current.load(); await current.save(); assert.equal(current.snapshot().active, null); assert.match(current.snapshot().error, /还没有分析结果/);
});

test("a selected failed analysis never silently borrows another successful result", async () => {
  const f = fixture(), failed = f.failed("selected-failure"); f.rows([failed, f.value.analysis]);
  f.analyses.detail = async () => ({ ...clone(f.value), analysis: clone(failed), suggestion: null, review: null });
  const session = new TradeReportsSession(f.api, { versions: async () => f.versions }, f.enterpriseId, f.recordId, undefined, f.analyses,
    { selection: { ...f.selection(), analysisId: failed.id } });
  await session.load(); await session.save(); assert.equal(writes(f).length, 0); assert.match(session.snapshot().error, /失败或结果尚未确认/);
});

test("service failures stay service failures; a review conflict cannot create or claim a report", async () => {
  for (const mode of ["service", "conflict"]) {
    const f = fixture(); await f.session.load();
    if (mode === "service") f.analyses.list = async () => { throw { status: 503 }; };
    else { f.value.review = null; f.value.analysis.reviewRevision = 0; f.analyses.review = async () => { throw { status: 409 }; }; }
    await f.session.save(); assert.equal(f.session.snapshot().active, null);
    assert.match(f.session.snapshot().error, mode === "service" ? /请求失败/ : /版本发生冲突/); assert.equal(writes(f).length, 0);
  }
});

test("login expiry clears the newly read analysis cache as well as reports and versions", async () => {
  const f = fixture(); await f.session.load(); assert.ok(f.session.snapshot().analysis);
  f.analyses.list = async () => { throw { status: 401 }; };
  await f.session.save(); assert.equal(f.session.snapshot().analysis, null); assert.equal(f.session.snapshot().active, null);
  assert.deepEqual(f.session.snapshot().versions, []); assert.equal(writes(f).length, 0);
});

test("a stale startup list cannot trigger later analysis reads after permission revalidation", async () => {
  const f = fixture(), gate = deferred(); let lists = 0;
  const api = { ...f.analyses, list: async () => { lists++; await gate.promise; return page([f.value.analysis]); } };
  const document = { ...f.source, id: f.recordId };
  const controller = createAnalysisController({ api, enterpriseId: f.enterpriseId, document, access });
  const start = controller.start(); controller.update(document, { ...access, view: false }); gate.resolve(); await start;
  assert.equal(lists, 1); assert.equal(f.calls.filter(call => call[0] === "detail").length, 0); assert.equal(controller.getSnapshot().detail, null);
});

test("invalidation after each awaited stage prevents chained writes, publication and browser download", async () => {
  for (const stage of ["list", "detail", "review", "create", "word"]) {
    const f = fixture(); await f.session.load();
    if (stage === "review") { f.value.review = null; f.value.analysis.reviewRevision = 0; }
    if (stage === "word") await f.session.save();
    const gate = deferred(), entered = deferred(), owner = ["create", "word"].includes(stage) ? f.api : f.analyses;
    const original = owner[stage]; owner[stage] = async (...args) => { entered.resolve(); await gate.promise; return original(...args); };
    const before = f.session.snapshot().active, beforeWrites = writes(f).length;
    const pending = stage === "word" ? f.session.downloadWord() : f.session.save();
    await entered.promise; f.session.invalidate(); gate.resolve(); await pending;
    assert.equal(f.session.snapshot().active, before); assert.equal(f.downloads.length, 0);
    assert.equal(writes(f).filter(call => call[0] === "report").length, stage === "create" || stage === "word" ? 1 : 0);
    if (["list", "detail"].includes(stage)) assert.equal(writes(f).length, beforeWrites);
  }
});

test("analysis startup selects a valid saved result beyond failed page one and does not auto-open historical sources", async () => {
  const f = fixture(); f.rows([...Array.from({ length: 20 }, (_, n) => f.failed(`failed-${n}`)), f.value.analysis]);
  const controller = createAnalysisController({ api: f.analyses, enterpriseId: f.enterpriseId, document: { ...f.source, id: f.recordId }, access });
  await controller.start(); assert.equal(controller.getSnapshot().detail.analysis.id, f.value.analysis.id); assert.equal(writes(f).length, 0);
  const g = fixture(); g.value.analysis.sourceRevision = 1; g.value.source.revision = 1;
  const other = createAnalysisController({ api: g.analyses, enterpriseId: g.enterpriseId, document: { ...g.source, id: g.recordId }, access });
  await other.start(); assert.equal(other.getSnapshot().detail, null);
});

test("a succeeded run without suggestion continues the original request; only explicit newRequest submits a paid analysis", async () => {
  const f = fixture(); f.value.suggestion = null; f.value.review = null; f.value.analysis.reviewRevision = 0;
  let refreshes = 0, submits = 0;
  const api = { ...f.analyses, refresh: async () => { refreshes++; return clone(f.value); }, submit: async () => { submits++; return clone(f.value); } };
  const controller = createAnalysisController({ api, enterpriseId: f.enterpriseId, document: { ...f.source, id: f.recordId }, access, wait: async () => {} });
  await controller.open(f.value.analysis.id); const readBefore = refreshes; await controller.submit();
  assert.ok(refreshes > readBefore); assert.equal(submits, 0);
  await controller.newRequest(); assert.equal(submits, 1);
});

test("the report primary action is blocked for dirty/read-only/missing-result states, with history collapsed", async () => {
  const f = fixture(); await f.session.load();
  const render = overrides => renderToStaticMarkup(React.createElement(TradeReportsView, { session: f.session, state: f.session.snapshot(),
    permissions: { view: true, operate: true, export: true }, exportEnabled: true, analysisEnabled: true, ...overrides }));
  assert.match(render(), /aria-label="保存分析草稿与报告">保存报告/);
  assert.match(render(), /<details[^>]*><summary>版本与报告历史/); assert.doesNotMatch(render(), /<details[^>]*open/);
  for (const overrides of [{ sourceDirty: true }, { permissions: { view: true, operate: false, export: true } },
    { state: { ...f.session.snapshot(), analysis: null } }]) assert.match(render(overrides), /disabled="" aria-label="保存分析草稿与报告"/);
});
