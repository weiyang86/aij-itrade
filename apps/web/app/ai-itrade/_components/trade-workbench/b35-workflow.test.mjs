import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, name) => String(name) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { FileUploadProgress } = require("../ai-progress/file-upload-progress.tsx");
const { AiProgress, modelCompletedStages } = require("../ai-progress/ai-progress.tsx");
const { TradeDocumentsSession } = require("./documents-model.ts");
const { createAnalysisController } = require("./trade-analysis/state.ts");
const { createRecognitionController } = require("./recognition-state.ts");
const { SAME_REQUEST_READ_LIMIT } = require("./same-request.ts");
const { TradeReportsSession } = require("./reports-state.ts");
const { syntheticWordSnapshot } = require("../../../../../api/src/plugins/ai-itrade/trade-reports/word-sample.ts");
const snapshot = syntheticWordSnapshot(), now = snapshot.createdAt;
const document = { id: snapshot.source.recordId, enterpriseId: snapshot.enterprise.id, revision: 2, draft: snapshot.source.draft,
  sourceMode: "file", file: { id: "file-synthetic", mimeType: "application/pdf", originalName: "合成贸易说明.pdf", size: 100, status: "active" }, step: 2,
  createdAt: now, updatedAt: now, synthetic: true, ownerMemberId: "synthetic-member" };
const access = { view: true, operate: true, execute: true, readRun: true };
const clone = value => structuredClone(value);
const summary = { id: snapshot.analysis.id, enterpriseId: document.enterpriseId, recordId: document.id, sourceRevision: 2, sourceIsCurrent: true,
  requestedByCurrentMember: true, runId: "synthetic-run", status: "succeeded", promptVersion: "itrade-trade-analysis/v2", parseErrorCode: null,
  reviewRevision: 0, createdAt: now, updatedAt: now };
const detail = () => ({ analysis: clone(summary), source: { revision: 2, draft: clone(document.draft) }, suggestion: clone(snapshot.analysis.suggestion), review: null, traceId: "synthetic-trace" });
const pending = status => ({ ...detail(), analysis: { ...summary, status }, suggestion: null });
function analysisFixture(statuses) {
  let submits = 0, reads = 0;
  const api = { submit: async () => { submits++; return pending("queued"); },
    refresh: async () => { const status = statuses[Math.min(reads++, statuses.length - 1)]; return status === "succeeded" ? detail() : pending(status); },
    list: async () => ({ items: [summary], total: 1, page: 1, pageSize: 20 }), detail: async () => pending("running") };
  const controller = createAnalysisController({ api, enterpriseId: document.enterpriseId, document, access, wait: async () => {} });
  return { controller, api, submits: () => submits, reads: () => reads };
}
test("synthetic upload events show initial zero, measured percentage and transport-only 100; unknown total stays uncomputed", () => {
  const html = progress => renderToStaticMarkup(React.createElement(FileUploadProgress, { progress }));
  assert.match(html(null), /0%/); assert.match(html({ loaded: 37, total: 100 }), /37%/);
  assert.match(html({ loaded: 0, total: 100 }), /value="0"/);
  assert.match(html({ loaded: 100, total: 100 }), /100%，等待服务器确认/);
  const unknown = html({ loaded: 12, total: null }); assert.match(unknown, /总字节数未知，暂不可计算百分比/); assert.doesNotMatch(unknown, /value="/);
  for (const progress of [{ loaded: 0, total: null }, { loaded: 12, total: 0 }, { loaded: NaN, total: 100 }, { loaded: -1, total: 100 }]) {
    assert.doesNotMatch(html(progress), /\d+%|value="/);
  }
  for (const [status, result, expected] of [[null, false, 0], ["queued", false, 1], ["running", false, 1], ["unknown", false, 1], ["failed", false, 1], ["succeeded", false, 2], ["succeeded", true, 3]]) {
    assert.equal(modelCompletedStages(status, result), expected);
  }
  const stages = renderToStaticMarkup(React.createElement(AiProgress, { phase: "generating", completedStages: 1 }));
  assert.match(stages, /阶段进度 33%/); assert.match(stages, /不是模型生成百分比/);
});
test("upload callback/state remains at real 100 until server confirms, and late bytes cannot change invalidated identity", async () => {
  let progress, finish;
  const uploaded = new Promise(resolve => { finish = resolve; });
  const session = new TradeDocumentsSession({}, document.enterpriseId, async (_file, callback) => { progress = callback; return uploaded; });
  const request = session.upload([new File(["%PDF"], "synthetic.pdf")]);
  progress({ loaded: 50, total: 100 }); assert.equal(session.snapshot().uploadProgress.loaded, 50);
  progress({ loaded: 100, total: 100 }); assert.equal(session.snapshot().busy, "upload"); assert.equal(session.snapshot().pendingFile, null);
  session.invalidate(); progress({ loaded: 7, total: 100 }); finish(document.file); await request;
  assert.equal(session.snapshot().uploadProgress.loaded, 100); assert.equal(session.snapshot().pendingFile, null);
});
test("PDF extraction reuses uploaded other classification and exact same import key after an uncertain save, without paid submission", async () => {
  let uploads = 0, previews = 0, creates = 0;
  const keys = [], imported = { ...clone(document), revision: 1 };
  const session = new TradeDocumentsSession({ read: async () => imported }, document.enterpriseId, async () => { uploads++; return document.file; });
  await session.upload([new File(["%PDF"], "synthetic.pdf")]);
  const pdf = { preview: async input => { previews++; assert.equal(input.documentType, "other"); return { file: { ...document.file, checksum: "a".repeat(64) }, documentType: "other", content: imported.draft.text }; },
    create: async input => { creates++; keys.push(input.idempotencyKey); if (creates === 1) throw { status: 503 };
      return { enterpriseId: document.enterpriseId, recordId: document.id, file: { ...document.file, checksum: "a".repeat(64) }, documentType: "other", sourceRevision: 1 }; } };
  await session.extractPdf(pdf); assert.equal(session.snapshot().active, null); assert.ok(session.snapshot().pendingFile);
  await session.extractPdf(pdf); assert.equal(session.snapshot().active.draft.documentType, "other"); assert.equal(session.snapshot().value.step, 2);
  assert.equal(uploads, 1); assert.equal(previews, 1); assert.equal(creates, 2); assert.equal(keys[0], keys[1]);
});
test("analysis automatically opens the saved request, reconciles it to a real result, and never submits on mount", async () => {
  const state = analysisFixture(["running", "succeeded"]); await state.controller.start();
  assert.equal(state.submits(), 0); assert.equal(state.reads(), 2); assert.equal(state.controller.getSnapshot().detail.analysis.id, summary.id);
  assert.deepEqual(state.controller.getSnapshot().detail.suggestion, snapshot.analysis.suggestion);
});
test("a saved unbound request can bind its first original Run while later Run replacement is rejected", async () => {
  const state = analysisFixture(["succeeded"]);
  state.api.detail = async () => ({ ...pending(null), analysis: { ...summary, status: null, runId: null } });
  await state.controller.start(); assert.equal(state.reads(), 1); assert.equal(state.submits(), 0);
  assert.equal(state.controller.getSnapshot().detail.analysis.runId, summary.runId);
  state.api.refresh = async () => ({ ...detail(), analysis: { ...summary, runId: "foreign-run" } });
  await state.controller.refresh(); assert.equal(state.controller.getSnapshot().detail.analysis.runId, summary.runId);
  assert.ok(state.controller.getSnapshot().error);
});
test("bounded reads do not admit duplicate paid runs; failed and unknown stop immediately with original identity", async () => {
  const state = analysisFixture(["queued"]); const first = state.controller.submit(); await state.controller.submit(); await first;
  assert.equal(state.submits(), 1); assert.equal(state.reads(), SAME_REQUEST_READ_LIMIT);
  assert.match(state.controller.getSnapshot().notice, /自动等待已结束/);
  await state.controller.submit(); assert.equal(state.submits(), 1);
  for (const status of ["failed", "unknown"]) {
    const terminal = analysisFixture([status]); await terminal.controller.submit();
    assert.equal(terminal.submits(), 1); assert.equal(terminal.reads(), 1); assert.equal(terminal.controller.getSnapshot().detail.analysis.status, status);
    assert.equal(terminal.controller.getSnapshot().detail.suggestion, null);
  }
});
test("recognition handles all five actual categories and same-request reads, preserving exact source and quote", async () => {
  for (const documentType of ["contract", "invoice", "packing-list", "customs", "other"]) {
    const selected = { ...clone(document), draft: { ...clone(document.draft), documentType } };
    let submits = 0, reads = 0;
    const value = { recognition: { ...summary, id: "synthetic-recognition", promptVersion: "itrade-trade-recognition/v2", reviewedRevision: null },
      suggestion: { documentType, summary: "合成文档摘要", fields: [{ id: "quantity", label: "采购数量", value: "100 台设备", quote: "100 台设备", occurrence: 1,
        start: document.draft.text.indexOf("100 台设备"), end: document.draft.text.indexOf("100 台设备") + 7 }] }, review: null, reviewerMemberId: null };
    const api = { submit: async () => { submits++; return { ...value, recognition: { ...value.recognition, status: "queued" }, suggestion: null }; },
      refresh: async () => { reads++; return value; } };
    const controller = createRecognitionController({ api, document: selected, access: { operate: true, execute: true, readRun: true, sourceDirty: false, documentBusy: false }, wait: async () => {} });
    await controller.submit(); assert.equal(submits, 1); assert.equal(reads, 1);
    assert.equal(controller.getSnapshot().detail.suggestion.documentType, documentType);
  }
});
test("permission revalidation cancels pending same-request wait without materializing late content", async () => {
  let release;
  const state = analysisFixture(["succeeded"]), waiting = new Promise(resolve => { release = resolve; });
  const controller = createAnalysisController({ api: state.api, enterpriseId: document.enterpriseId, document, access, wait: async () => waiting });
  const request = controller.submit(); await new Promise(resolve => setImmediate(resolve));
  controller.update(document, { ...access, operate: false }); release(); await request;
  assert.equal(state.reads(), 0); assert.equal(controller.getSnapshot().detail.suggestion, null); assert.equal(controller.getSnapshot().pending, null);
});
test("step five explicitly saves draft and canonical report once through original owners, with no AI submission", async () => {
  const calls = [], value = detail();
  const report = { id: "synthetic-report", recordId: document.id, enterpriseId: document.enterpriseId, sourceRevision: 2, format: "json", formatVersion: 3,
    title: snapshot.title, createdBy: snapshot.createdBy, createdAt: snapshot.createdAt, synthetic: true, analysisId: summary.id, analysisRevision: 1, snapshot };
  const api = { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }), create: async (_record, input) => { calls.push(["report", input]); return report; } };
  const analyses = { list: async () => ({ items: [summary], total: 1, page: 1, pageSize: 20 }), detail: async () => clone(value),
    review: async (_record, _analysis, input) => { calls.push(["review", input]); value.analysis.reviewRevision = 1; value.review = clone(snapshot.analysis.review); return clone(value); } };
  const session = new TradeReportsSession(api, { versions: async () => [{ revision: 2, draft: document.draft }] }, document.enterpriseId, document.id, undefined, analyses);
  await session.load(); assert.equal(calls.length, 0);
  const first = session.save(); await session.save(); await first;
  assert.deepEqual(calls.map(call => call[0]), ["review", "report"]);
  assert.equal(calls[1][1].analysisId, summary.id); assert.equal(calls[1][1].analysisRevision, 1);
  assert.equal(session.snapshot().active.snapshot, snapshot);
  await session.save(); assert.equal(calls.filter(call => call[0] === "review").length, 1);
});
test("step five late identity change and review CAS denial cannot create a report", async () => {
  for (const mode of ["stale", "conflict"]) {
    let release, creates = 0, lists = 0;
    const waiting = new Promise(resolve => { release = resolve; });
    const analyses = { list: async () => { if (++lists > 1 && mode === "stale") await waiting; return { items: [summary], total: 1, page: 1, pageSize: 20 }; }, detail: async () => detail(),
      review: async () => { throw { status: 409 }; } };
    const session = new TradeReportsSession({ list: async () => ({ items: [] }), create: async () => { creates++; } },
      { versions: async () => [{ revision: 2, draft: document.draft }] }, document.enterpriseId, document.id, undefined, analyses);
    await session.load(); const request = session.save();
    if (mode === "stale") { session.invalidate(); release(); } await request;
    assert.equal(creates, 0); assert.equal(session.snapshot().active, null);
    if (mode === "conflict") assert.match(session.snapshot().error, /冲突/);
  }
});
