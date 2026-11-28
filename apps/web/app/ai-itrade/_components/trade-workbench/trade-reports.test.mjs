import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, name) => String(name) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { TradeReportsSession } = require("./reports-state.ts");
const { TradeReportsPanel, TradeReportsView, TradeReportDetails } = require("./trade-reports-panel.tsx");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { AI_REPORT_TITLE, ANALYSIS_REPORT_TITLE, REPORT_TITLE } = require("./reports-types.ts");

// Target asynchronous API substitutes and SSR only; no real HTTP/page/PG acceptance claim.
const draft = text => ({ documentType: "contract", text, fields: [{ id: "amount", label: "金额", value: "100 USD", provenance: "manual" }] });
const versions = [2, 1].map(revision => ({ revision, draft: draft(`源版本${revision}人工原文`), step: 2, actorMemberId: "source-actor", createdAt: "2026-11-27T00:00:00Z" }));
function report(revision = 1, overrides = {}) {
  return { id: `report-${revision}`, enterpriseId: "enterprise-1", recordId: "record-1", sourceRevision: revision, format: "json", formatVersion: 1,
    title: REPORT_TITLE, synthetic: true, createdBy: "member-1", createdAt: "2026-11-28T00:00:00Z",
    snapshot: { title: REPORT_TITLE, format: "json", formatVersion: 1, enterprise: { id: "enterprise-1", name: "创建时企业名称", synthetic: true },
      source: { recordId: "record-1", sourceRevision: revision, sourceMode: "text", versionActorMemberId: "source-actor", versionCreatedAt: "2026-11-27T00:00:00Z",
        step: 2, draft: draft(`源版本${revision}人工原文`), originalFile: null }, createdBy: "member-1", createdAt: "2026-11-28T00:00:00Z" }, ...overrides };
}
function aiReport(revision = 2) {
  const value = report(revision);
  value.title = AI_REPORT_TITLE; value.formatVersion = 2;
  value.snapshot.title = AI_REPORT_TITLE; value.snapshot.formatVersion = 2;
  value.snapshot.recognition = { id: "recognition-1", runId: "run-1", traceId: "trace-1", promptVersion: "itrade-trade-recognition/v1",
    sourceRevision: 1, reviewedRevision: 2, appliesToSelectedRevision: revision === 2,
    suggestion: { documentType: "contract", summary: "模型摘要", fields: [
      { id: "amount", label: "金额", value: "100 USD", quote: "100 USD", occurrence: 1, start: 0, end: 7 },
      { id: "removed", label: "旧字段", value: "不接受", quote: "原文", occurrence: 2, start: 10, end: 12 }] },
    review: { documentType: "invoice", summary: "人工摘要", fields: [
      { id: "amount", label: "复核金额", value: "200 USD" }, { id: "added", label: "人工新增", value: "300 USD" }] } };
  return value;
}
function analysisReport(reviewRevision = 1, recognition = false) {
  const value = recognition ? aiReport(2) : report(2);
  value.id = `report-v3-review-${reviewRevision}`; value.title = ANALYSIS_REPORT_TITLE; value.formatVersion = 3;
  value.analysisId = "analysis-1"; value.analysisRevision = reviewRevision;
  value.snapshot.title = ANALYSIS_REPORT_TITLE; value.snapshot.formatVersion = 3;
  value.snapshot.analysis = { id: "analysis-1", sourceRevision: 2, runId: "analysis-run", traceId: "analysis-trace", promptVersion: "itrade-trade-analysis/v1",
    suggestion: { documentType: "contract", summary: "分析模型建议", items: [{ id: "analysis-item", kind: "logistics-check", title: "物流核对", detail: "核对单据内容",
      quote: "人工原文", occurrence: 1, start: 4, end: 8 }] },
    review: { revision: reviewRevision, summary: `人工分析版本${reviewRevision}`, items: [{ id: "analysis-item", kind: "logistics-check", title: "人工物流说明", detail: "仍待核实" }],
      confirmedBy: "review-member", confirmedAt: "2026-11-29T00:00:00Z" } };
  return value;
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const saved = new Map(), calls = [], downloads = [];
  const api = {
    create: async (id, input) => { calls.push(["create", id, input]); const value = saved.get(input.sourceRevision) ?? report(input.sourceRevision); saved.set(input.sourceRevision, value); return value; },
    list: async (enterpriseId, id, page, pageSize) => { calls.push(["list", enterpriseId, id, page]); return { items: [...saved.values()], total: saved.size, page, pageSize }; },
    read: async (enterpriseId, id, reportId) => { calls.push(["read", enterpriseId, id, reportId]); return [...saved.values()].find(value => value.id === reportId) ?? report(); },
    export: async (enterpriseId, id, reportId) => { calls.push(["export", enterpriseId, id, reportId]); return { blob: new Blob(["json"], { type: "application/json" }), originalName: "review.json" }; },
  };
  const documents = { versions: async (enterpriseId, id) => { calls.push(["versions", enterpriseId, id]); return versions; } };
  const session = new TradeReportsSession(api, documents, "enterprise-1", "record-1", file => downloads.push(file));
  return { api, documents, session, saved, calls, downloads };
}
const permissions = { view: true, operate: true, export: true };
const html = (f, rights = permissions) => renderToStaticMarkup(React.createElement(TradeReportsView, { session: f.session, state: f.session.snapshot(), permissions: rights, exportEnabled: true }));

test("only persisted versions can be chosen; old version creation waits without claiming success and history then re-reads from server", async () => {
  const f = fixture(); await f.session.load(); f.session.select(1); f.session.select(99);
  assert.equal(f.session.snapshot().sourceRevision, 1);
  const wait = deferred(), create = f.api.create;
  f.api.create = async (...args) => { await wait.promise; return create(...args); };
  const pending = f.session.save();
  assert.equal(f.session.snapshot().busy, "save"); assert.equal(f.session.snapshot().active, null);
  assert.ok(html(f).includes("正在保存报告，请等待服务器确认")); assert.ok(!html(f).includes("已由服务器保存"));
  wait.resolve(); await pending;
  assert.equal(f.session.snapshot().active.sourceRevision, 1); assert.equal(f.session.snapshot().page.items[0].sourceRevision, 1);
  const call = f.calls.find(call => call[0] === "create"); assert.deepEqual(call, ["create", "record-1", { enterpriseId: "enterprise-1", sourceRevision: 1 }]);
  assert.ok(html(f).includes("源版本1人工原文")); assert.ok(html(f).includes("已由服务器保存"));
});

test("save failure retains source selection and preview, no false saved report, concurrent clicks send once", async () => {
  const f = fixture(); await f.session.load(); f.session.select(1);
  const wait = deferred(); let count = 0;
  f.api.create = () => { count++; return wait.promise; };
  const pending = f.session.save(); await f.session.save();
  assert.equal(count, 1); wait.reject(new Error("offline")); await pending;
  assert.equal(f.session.snapshot().sourceRevision, 1); assert.equal(f.session.snapshot().active, null);
  assert.ok(html(f).includes("尚未确认")); assert.ok(html(f).includes("源版本1人工原文")); assert.ok(!html(f).includes("已由服务器保存"));
});

test("new mount/login session recovers history and selected report through list/read, with no browser persistence", async () => {
  const f = fixture(); await f.session.load(); f.session.select(1); await f.session.save(); f.session.invalidate();
  const remounted = new TradeReportsSession(f.api, f.documents, "enterprise-1", "record-1");
  await remounted.load(); assert.equal(remounted.snapshot().page.items.length, 1);
  assert.equal(remounted.snapshot().active, null); await remounted.open("report-1");
  assert.equal(remounted.snapshot().active.snapshot.source.draft.text, "源版本1人工原文");
  assert.ok(f.calls.some(call => call[0] === "read" && call[3] === "report-1"));
});

test("same-version idempotent response remains one history report, separate version remains separately selectable", async () => {
  const f = fixture(); await f.session.load(); f.session.select(1); await f.session.save(); await f.session.save();
  assert.equal(f.session.snapshot().page.total, 1);
  f.session.select(2); await f.session.save(); assert.equal(f.session.snapshot().page.total, 2);
  await f.session.open("report-1"); assert.equal(f.session.snapshot().active.sourceRevision, 1);
  assert.equal(f.session.snapshot().sourceRevision, 2, "history selection does not overwrite create source choice");
});

test("failed history refresh after confirmed save distinguishes saved report from list failure", async () => {
  const f = fixture(); await f.session.load(); f.api.list = async () => { throw new Error("list offline"); };
  await f.session.save(); assert.equal(f.session.snapshot().active.id, "report-2");
  assert.ok(f.session.snapshot().notice.includes("已由服务器保存")); assert.ok(f.session.snapshot().error.includes("报告已保存，报告历史刷新失败"));
});

test("unmounted or switched document/session ignores late list/read/save responses", async () => {
  for (const operation of ["load", "open", "save"]) {
    const f = fixture(); await f.session.load(); const wait = deferred();
    if (operation === "load") f.api.list = () => wait.promise;
    if (operation === "open") f.api.read = () => wait.promise;
    if (operation === "save") f.api.create = () => wait.promise;
    const pending = operation === "load" ? f.session.load() : operation === "open" ? f.session.open("report-1") : f.session.save();
    f.session.invalidate();
    wait.resolve(operation === "load" ? { items: [report()], total: 1, page: 1, pageSize: 20 } : report());
    await pending; assert.equal(f.session.snapshot().active, null); assert.equal(f.session.snapshot().page.items.length, 0);
  }
});

test("cross-enterprise/record/list/detail id responses never display foreign report", async () => {
  for (const overrides of [{ enterpriseId: "foreign" }, { recordId: "foreign" }, { format: "pdf" }, { formatVersion: 2 }, { formatVersion: 3 }]) {
    const f = fixture(); f.api.list = async () => ({ items: [report(1, overrides)], total: 1, page: 1, pageSize: 20 });
    await f.session.load(); assert.equal(f.session.snapshot().page.items.length, 0);
    f.api.read = async () => report(1, overrides); await f.session.open("report-1"); assert.equal(f.session.snapshot().active, null);
  }
  const f = fixture(); f.api.read = async () => report(1, { id: "other-report" });
  await f.session.open("report-1"); assert.equal(f.session.snapshot().active, null);
});

test("server returning wrong source revision cannot be claimed as successful save", async () => {
  const f = fixture(); await f.session.load(); f.session.select(1); f.api.create = async () => report(2);
  await f.session.save(); assert.equal(f.session.snapshot().active, null); assert.ok(f.session.snapshot().error);
});

test("401 clears all cached report/versions while operate-only 403 retains selected input for host revalidation", async () => {
  const f = fixture(); await f.session.load(); f.session.select(1); await f.session.save();
  f.api.create = async () => { throw { status: 403 }; }; await f.session.save();
  assert.equal(f.session.snapshot().sourceRevision, 1); assert.equal(f.session.snapshot().active.id, "report-1");
  f.api.read = async () => { throw { status: 401 }; }; await f.session.open("report-1");
  assert.equal(f.session.snapshot().active, null); assert.equal(f.session.snapshot().versions.length, 0);
  assert.equal(f.session.snapshot().page.items.length, 0); assert.equal(f.session.snapshot().sourceRevision, null);
});

test("export waits for byte response, separate sink is called once, repeated clicks while waiting send once", async () => {
  const f = fixture(); await f.session.open("report-1"); const wait = deferred(); let count = 0;
  f.api.export = () => { count++; return wait.promise; };
  const pending = f.session.download(); await f.session.download();
  assert.equal(count, 1); assert.equal(f.downloads.length, 0); assert.equal(f.session.snapshot().notice, "");
  wait.resolve({ blob: new Blob(["json"]), originalName: "review.json" }); await pending;
  assert.equal(f.downloads.length, 1); assert.ok(f.session.snapshot().notice.includes("JSON 已取回"));
});

test("late export after invalidation and export denial produce zero browser download effects", async () => {
  const f = fixture(); await f.session.open("report-1"); const wait = deferred(); f.api.export = () => wait.promise;
  const pending = f.session.download(); f.session.invalidate();
  wait.resolve({ blob: new Blob(["json"]), originalName: "review.json" }); await pending; assert.equal(f.downloads.length, 0);
  f.api.export = async () => { throw { status: 403 }; }; await f.session.download(); assert.equal(f.downloads.length, 0);
  assert.ok(!f.session.snapshot().notice.includes("已取回"));
});

test("original SideEffectFence cancels session-revalidated response and consumes successful receipt exactly once", async () => {
  const f = fixture(), fence = new SideEffectFence(); fence.activate();
  const session = new TradeReportsSession(f.api, f.documents, "enterprise-1", "record-1", file => fence.deliver(file, value => f.downloads.push(value)));
  await session.load(); session.select(1); await session.open("report-1");
  const wait = deferred(); f.api.export = async () => { const generation = fence.begin(); return fence.issue(await wait.promise, generation); };
  const pending = session.download(); fence.invalidate(); fence.activate();
  wait.resolve({ blob: new Blob(["json"]), originalName: "review.json" }); await pending;
  assert.equal(f.downloads.length, 0); assert.equal(session.snapshot().sourceRevision, 1); assert.ok(session.snapshot().notice.includes("重新核验而取消"));
  let receipt;
  f.api.export = async () => { receipt = fence.issue({ blob: new Blob(["json"]), originalName: "review.json" }, fence.begin()); return receipt; };
  await session.download(); assert.equal(f.downloads.length, 1);
  assert.throws(() => fence.deliver(receipt, () => f.downloads.push("again")), /cancelled/);
});

test("empty/loading/error/read-only view is honest and keyboard uses native labeled controls", async () => {
  const f = fixture(); assert.ok(html(f).includes("尚无已保存报告"));
  const wait = deferred(); f.documents.versions = () => wait.promise;
  const pending = f.session.load(); assert.ok(html(f).includes("正在读取源版本与报告历史"));
  assert.ok(!html(f).includes("尚无已保存报告")); wait.reject(new Error("offline")); await pending;
  assert.ok(html(f).includes("报告历史尚未读取成功"));
  const denied = renderToStaticMarkup(React.createElement(TradeReportsPanel, { document: { id: "record-1", enterpriseId: "enterprise-1" }, api: f.api,
    documentsApi: f.documents, permissions: { view: false, operate: false, export: false }, sessionKey: "session" }));
  assert.ok(denied.includes("没有此企业文档报告")); assert.ok(!denied.includes("选择已保存"));
  const readonly = html(f, { view: true, operate: false, export: false });
  assert.ok(readonly.includes("只读")); assert.match(readonly, /disabled=""[^>]*>保存选定版本/);
  assert.match(readonly, /<label[^>]*>选择已保存源版本<select/);
});

test("detail shows original saved enterprise/synthetic/source/manual field values and escapes markup, without fabricated analysis", () => {
  const value = report(); value.snapshot.source.draft.text = "<script>bad</script>";
  value.snapshot.source.originalFile = { recordId: "record-1", access: "original-document-file-endpoint", status: "requires-original-file-authorization" };
  const result = renderToStaticMarkup(React.createElement(TradeReportDetails, { report: value }));
  for (const text of [REPORT_TITLE, "创建时企业名称", "合成资料", "100 USD", "人工填写", "原文件受控引用", "独立核验", "&lt;script&gt;"]) assert.ok(result.includes(text), text);
  assert.ok(!result.includes("<script>")); assert.ok(!result.includes("已完成AI"));
  const sources = ["reports-state.ts", "reports-source.ts", "trade-reports-panel.tsx"].map(name => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(sources, /localStorage|sessionStorage|dangerouslySetInnerHTML|URL\.createObjectURL|fetch\(/);
});

test("v2 history/detail/create/download preserve server version and source with the original API and download fence", async () => {
  const f = fixture(), value = aiReport();
  f.api.create = async (id, input) => { f.calls.push(["create", id, input]); f.saved.set(2, value); return value; };
  await f.session.load(); await f.session.save();
  assert.equal(f.session.snapshot().active.formatVersion, 2); assert.equal(f.session.snapshot().page.items[0].title, AI_REPORT_TITLE);
  assert.deepEqual(f.calls.find(call => call[0] === "create"), ["create", "record-1", { enterpriseId: "enterprise-1", sourceRevision: 2 }]);
  await f.session.open("report-2"); assert.equal(f.session.snapshot().active.snapshot.recognition.runId, "run-1");
  await f.session.download(); assert.equal(f.downloads.length, 1);
  const result = html(f);
  for (const text of [AI_REPORT_TITLE, "recognition-1", "run-1", "trace-1", "itrade-trade-recognition/v1", "模型摘要", "人工摘要", "100 USD", "200 USD", "300 USD", "未接受此字段", "人工新增", "原文引用", "第 2 次", "版本一致"]) assert.ok(result.includes(text), text);
});

test("later human revision explicitly displays historical relation without claiming a new recognition", async () => {
  const value = aiReport(3); value.snapshot.source.draft.text = "人工后续改写";
  const result = renderToStaticMarkup(React.createElement(TradeReportDetails, { report: value }));
  for (const text of ["历史关联", "后续人工保存版本", "未重新识别", "人工后续改写", "模型摘要", "人工复核版本"]) assert.ok(result.includes(text), text);
});

test("unknown versions, version/title mismatches, invalid recognition/review/source references fail before active state", async () => {
  const mutations = [value => { value.snapshot.formatVersion = 1; }, value => { value.snapshot.title = REPORT_TITLE; },
    value => { delete value.snapshot.recognition; }, value => { value.snapshot.recognition.promptVersion = "foreign"; },
    value => { value.snapshot.recognition.runId = "../foreign"; }, value => { value.snapshot.recognition.reviewedRevision = 3; },
    value => { value.snapshot.recognition.appliesToSelectedRevision = false; }, value => { value.snapshot.recognition.suggestion.fields[0].occurrence = 0; },
    value => { value.snapshot.recognition.suggestion.fields[0].end = 99; }, value => { value.snapshot.recognition.suggestion.rawHeaders = "hidden"; },
    value => { value.snapshot.recognition.review.fields[0].quote = "not a review field"; }, value => { value.snapshot.recognition.suggestion.fields = []; }];
  for (const mutate of mutations) {
    const f = fixture(), value = aiReport(); mutate(value); f.api.read = async () => value;
    await f.session.open("report-2"); assert.equal(f.session.snapshot().active, null); assert.ok(f.session.snapshot().error);
  }
});

test("v1 and v2 same-source reports remain separately selectable and v2 text is escaped safely", async () => {
  const f = fixture(), old = report(2), ai = aiReport(); ai.id = "report-v2";
  ai.snapshot.recognition.suggestion.summary = "<script>model</script>";
  ai.snapshot.recognition.review.fields[0].value = '<img src="x" onerror="bad()">';
  f.api.list = async () => ({ items: [old, ai], total: 2, page: 1, pageSize: 20 });
  f.api.read = async (_enterprise, _record, id) => id === old.id ? old : ai;
  await f.session.load(); assert.equal(f.session.snapshot().page.total, 2);
  await f.session.open(old.id); assert.equal(f.session.snapshot().active.formatVersion, 1);
  await f.session.open(ai.id); assert.equal(f.session.snapshot().active.formatVersion, 2);
  assert.equal(f.session.snapshot().sourceRevision, 2);
  const result = html(f);
  assert.ok(result.includes("&lt;script&gt;model&lt;/script&gt;")); assert.ok(result.includes("&lt;img"));
  assert.doesNotMatch(result, /<script>|<img /);
});

test("mixed v1/v2/v3 history retains original report behavior and independent immutable human report versions", async () => {
  const f = fixture(), values = [report(2), { ...aiReport(2), id: "report-v2" }, analysisReport(1), analysisReport(2, true)];
  f.api.list = async () => ({ items: values, total: values.length, page: 1, pageSize: 20 });
  f.api.read = async (_enterprise, _record, id) => values.find(value => value.id === id);
  await f.session.load(); assert.equal(f.session.snapshot().page.total, 4);
  for (const value of values) {
    await f.session.open(value.id); assert.equal(f.session.snapshot().active.id, value.id);
    assert.equal(f.session.snapshot().active.formatVersion, value.formatVersion);
    await f.session.download();
  }
  assert.equal(f.downloads.length, 4); assert.equal(f.session.snapshot().sourceRevision, 2);
  const result = html(f);
  for (const text of [ANALYSIS_REPORT_TITLE, "analysis-run", "analysis-trace", "itrade-trade-analysis/v1", "人工分析版本2", "review-member", "待核实", "原文位置 [4, 8)", "AI识别来源与当时人工复核"]) assert.ok(result.includes(text), text);
  const noSummaryIds = analysisReport(); delete noSummaryIds.analysisId; delete noSummaryIds.analysisRevision;
  f.api.read = async () => noSummaryIds; await f.session.open(noSummaryIds.id); assert.equal(f.session.snapshot().active.id, noSummaryIds.id);
});

test("v3 source/quote/manual-revision/identity tampering is rejected without dropping prior selected report", async () => {
  for (const alter of [value => value.snapshot.analysis.sourceRevision = 1, value => value.snapshot.analysis.promptVersion = "foreign",
    value => value.snapshot.analysis.suggestion.items[0].quote = "fabricated", value => value.snapshot.analysis.suggestion.items[0].occurrence = 2,
    value => value.snapshot.analysis.review.items[0].kind = "data-gap", value => value.analysisId = "foreign",
    value => value.analysisRevision = 2, value => value.snapshot.analysis.review.revision = 0,
    value => value.snapshot.analysis.runId = "../foreign", value => value.snapshot.analysis.review.confirmedBy = "",
    value => value.snapshot.analysis.rawHeaders = "private", value => value.snapshot.formatVersion = 2]) {
    const f = fixture(); await f.session.open("report-1"); const value = analysisReport(); alter(value);
    f.api.read = async () => value; await f.session.open(value.id);
    assert.equal(f.session.snapshot().active.id, "report-1"); assert.ok(f.session.snapshot().error);
  }
});

test("v3 escaped manual content and old v1/v2 descriptions remain separate", () => {
  const value = analysisReport(); value.snapshot.analysis.review.summary = "<script>manual</script>";
  const result = renderToStaticMarkup(React.createElement(TradeReportDetails, { report: value }));
  assert.ok(result.includes("&lt;script&gt;manual&lt;/script&gt;")); assert.doesNotMatch(result, /<script>|已完成风险|风险等级/);
  for (const old of [report(), aiReport()]) {
    const oldResult = renderToStaticMarkup(React.createElement(TradeReportDetails, { report: old }));
    assert.ok(oldResult.includes(old.title)); assert.doesNotMatch(oldResult, /已保存贸易分析来源与人工版本/);
  }
});
