import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, name) => String(name) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createAnalysisController } = require("./state.ts");
const { AnalysisPanel, AnalysisView } = require("./panel.tsx");
const { AiProgress } = require("../../ai-progress/ai-progress.tsx");
const { SavedSourceAnalysisPanel } = require("./saved-source-panel.tsx");
const { createTradeAnalysisApi } = require("./api.ts");
const { analysisInputIssue } = require("./source.ts");
const { SideEffectFence } = require("../../../_host/side-effect-fence.ts");
const { buildAnalysisReportSnapshot } = require("../../../../../../api/src/plugins/ai-itrade/trade-reports/analysis-snapshot.ts");
const clone = value => structuredClone(value);
const draft = text => ({ documentType: "contract", text, fields: [{ id: "field-1", label: "金额", value: "100 USD", provenance: "manual" }] });
const document = { id: "record-1", revision: 2, draft: draft("当前保存的源文档"), synthetic: true };
const access = { view: true, operate: true, execute: true, readRun: true };
const permissions = { view: true, operate: true, export: true };
const content = { summary: "人工确认摘要", items: [{ id: "item-1", kind: "data-gap", title: "核对金额", detail: "请人工补充金额依据" }] };
test("terminal processing errors show a stopped state with no fake 66 percent progress or waiting instruction", () => {
  const html = renderToStaticMarkup(React.createElement(AiProgress, { phase: "error", completedStages: 2 }));
  assert.match(html, /处理已结束/); assert.doesNotMatch(html, /66%|<progress|role="progressbar"|请稍候|处理中/);
});
function version(revision = 1) { return { ...clone(content), revision, confirmedBy: "member-1", confirmedAt: "2026-11-29T00:00:00Z" }; }
function detail(revision = 1) {
  return { analysis: { id: "analysis-1", enterpriseId: "enterprise-1", recordId: "record-1", sourceRevision: revision,
    sourceIsCurrent: revision === 2, requestedByCurrentMember: true, runId: "run-1", status: "succeeded", promptVersion: "itrade-trade-analysis/v1",
    parseErrorCode: null, reviewRevision: 0, createdAt: "2026-11-29T00:00:00Z", updatedAt: "2026-11-29T00:00:00Z" },
    source: { revision, draft: draft("历史原文金额100 USD，金额100 USD") }, traceId: "trace-1",
    suggestion: { documentType: "contract", summary: "模型摘要待核实", items: [{ id: "item-1", kind: "data-gap", title: "核对金额", detail: "金额待核实",
      quote: "100 USD", occurrence: 1, start: 6, end: 13 }] }, review: null };
}
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture() {
  let current = detail();
  const calls = [], reports = [], reviews = [];
  const api = {
    list: async (...args) => { calls.push(["list", ...args]); return { items: [clone(current.analysis)], total: 1, page: args[2], pageSize: args[3] }; },
    detail: async (...args) => { calls.push(["detail", ...args]); return clone(current); },
    submit: async (...args) => { calls.push(["submit", ...args]); current = detail(args[1].expectedRevision); return clone(current); },
    refresh: async (...args) => { calls.push(["refresh", ...args]); return clone(current); },
    review: async (...args) => { calls.push(["review", ...args]); const body = args[2];
      if (body.expectedReviewRevision !== current.analysis.reviewRevision) throw { status: 409 };
      const saved = { ...clone(body.review), revision: body.expectedReviewRevision + 1, confirmedBy: "member-1", confirmedAt: "2026-11-29T00:00:00Z" };
      reviews.push(saved); current.review = saved; current.analysis.reviewRevision = saved.revision; return clone(current); },
    reviews: async (...args) => { calls.push(["reviews", ...args]); return { items: clone(reviews).reverse(), total: reviews.length, page: args[3], pageSize: args[4] }; },
    reviewVersion: async (...args) => { calls.push(["reviewVersion", ...args]); return clone(reviews.find(item => item.revision === args[3])); },
    createReport: async (...args) => { calls.push(["report", ...args]); const review = reviews.find(item => item.revision === args[1].analysisRevision);
      return report(current, review); },
  };
  let keys = 0;
  const controller = createAnalysisController({ api, enterpriseId: "enterprise-1", document, access, requestKey: () => `key-${++keys}`, onReportCreated: value => reports.push(value) });
  const props = { api, enterprise: { id: "enterprise-1", name: "测试企业" }, document, permissions, executeAllowed: true, readRunAllowed: true, sessionKey: "session-1" };
  const html = (overrides = {}) => renderToStaticMarkup(React.createElement(AnalysisView, { ...props, controller, state: controller.getSnapshot(), ...overrides }));
  return { api, calls, controller, reports, reviews, props, html, get current() { return current; }, set current(value) { current = value; } };
}
test("invalid finished output is terminal and an explicit new request is required before another paid analysis", async () => {
  const f = fixture();
  f.current = { ...detail(2), source: { revision: 2, draft: clone(document.draft) }, analysis: { ...detail(2).analysis, parseErrorCode: "ANALYSIS_OUTPUT_INVALID" }, suggestion: null };
  await f.controller.start();
  const html = f.html();
  assert.match(html, /本次分析已停止/); assert.match(html, /重新分析此文档（可能产生费用）/);
  assert.match(html, /引用核对未通过/); assert.doesNotMatch(html, /原运行成功/);
  assert.doesNotMatch(html, /66%|请稍候|<progress|role="progressbar"/);
  assert.equal(f.calls.filter(call => call[0] === "refresh").length, 0);
  await f.controller.submit(); assert.equal(f.calls.filter(call => call[0] === "submit").length, 0);
  await f.controller.newRequest(); assert.equal(f.calls.filter(call => call[0] === "submit").length, 1);
  assert.equal(f.controller.getSnapshot().detail.analysis.parseErrorCode, null);
});
function baseReport(source = detail().source, recognition) {
  return { title: recognition ? "人工复核报告 / 含AI识别来源，未进行风险分析" : "人工复核报告 / 未进行AI识别或风险分析", format: "json", formatVersion: recognition ? 2 : 1,
    enterprise: { id: "enterprise-1", name: "保存时企业名称", synthetic: true },
    source: { recordId: "record-1", sourceRevision: source.revision, sourceMode: "text", versionActorMemberId: "source-member", versionCreatedAt: "2026-11-28T00:00:00Z",
      step: 2, draft: clone(source.draft), originalFile: null }, createdBy: "member-1", createdAt: "2026-11-29T00:00:00Z", ...(recognition ? { recognition } : {}) };
}
function projection(value = detail(), review = version()) {
  return { id: value.analysis.id, sourceRevision: value.analysis.sourceRevision, runId: value.analysis.runId, traceId: value.traceId,
    promptVersion: value.analysis.promptVersion, suggestion: value.suggestion, review };
}
function report(value, review) {
  const snapshot = buildAnalysisReportSnapshot(baseReport(value.source), projection(value, review));
  return { id: "report-3", recordId: "record-1", enterpriseId: "enterprise-1", sourceRevision: value.source.revision,
    format: "json", formatVersion: 3, title: snapshot.title, synthetic: true, createdBy: snapshot.createdBy, createdAt: snapshot.createdAt,
    analysisId: value.analysis.id, analysisRevision: review.revision, snapshot };
}

test("historical analysis displays server source, never substitutes current draft; evidence is anchored to that source", async () => {
  const f = fixture(); await f.controller.open("analysis-1");
  assert.match(f.html(), /历史原文金额100 USD/); assert.doesNotMatch(f.html(), /当前保存的源文档/);
  assert.match(f.html(), /查看分析原文 · 版本 1/); assert.match(f.html(), /待核实/);
  const broken = fixture(); broken.current.suggestion.items[0].start = 0;
  await broken.controller.open("analysis-1"); assert.equal(broken.controller.getSnapshot().detail, null);
  assert.match(broken.controller.getSnapshot().error, /尚未确认/);
});

test("human confirmation appends versions with CAS, never changes original suggestion or saved source", async () => {
  const f = fixture(); await f.controller.open("analysis-1"); const original = clone(f.controller.getSnapshot().detail);
  f.controller.edit(clone(content)); await f.controller.save();
  assert.equal(f.controller.getSnapshot().detail.review.revision, 1);
  f.controller.edit({ ...clone(content), summary: "人工第二版" }); await f.controller.save();
  assert.deepEqual(f.calls.filter(item => item[0] === "review").map(item => item[3].expectedReviewRevision), [0, 1]);
  assert.deepEqual(f.controller.getSnapshot().detail.suggestion, original.suggestion);
  assert.deepEqual(f.controller.getSnapshot().detail.source, original.source);
  assert.equal(f.controller.getSnapshot().detail.review.revision, 2);
  assert.match(f.html(), /人工确认已由系统追加为版本 2/);
  await f.controller.reviews(); await f.controller.reviewVersion(1);
  assert.equal(f.controller.getSnapshot().selectedReview.revision, 1);
  assert.equal(f.controller.getSnapshot().editor.summary, "人工第二版", "history never overwrites current editor");
  await f.controller.report(); assert.equal(f.reports[0].analysisRevision, 1);
  assert.deepEqual(f.calls.find(item => item[0] === "report")[2], { enterpriseId: "enterprise-1", sourceRevision: 1, analysisId: "analysis-1", analysisRevision: 1 });
});

test("409 keeps typed review; latest reload preserves edits and advances explicit CAS confirmation", async () => {
  const f = fixture(); await f.controller.open("analysis-1"); f.controller.edit(clone(content));
  f.current.review = version(); f.current.analysis.reviewRevision = 1;
  await f.controller.save(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().dirty, true);
  assert.equal(f.controller.getSnapshot().editor.summary, content.summary); assert.match(f.html(), /保存版本发生冲突/);
  const count = f.calls.length; await f.controller.save(); assert.equal(f.calls.length, count);
  await f.controller.open("analysis-1"); assert.equal(f.controller.getSnapshot().editor.summary, content.summary);
  assert.equal(f.controller.getSnapshot().conflict, false); await f.controller.save(); assert.equal(f.controller.getSnapshot().detail.review.revision, 2);
});

test("intermediate blank input is editable, invalid confirmation is rejected, and immutable IDs/kinds cannot be altered", async () => {
  const f = fixture(); await f.controller.open("analysis-1");
  const value = clone(content); value.items[0].title = ""; f.controller.edit(value);
  assert.equal(f.controller.getSnapshot().editor.items[0].title, ""); await f.controller.save(); assert.equal(f.calls.filter(item => item[0] === "review").length, 0);
  const changed = clone(content); changed.items[0].kind = "observation"; f.controller.edit(changed);
  assert.equal(f.controller.getSnapshot().editor.items[0].kind, "data-gap");
  changed.items[0].id = "other"; f.controller.edit(changed); assert.equal(f.controller.getSnapshot().editor.items[0].id, "item-1");
});

test("uncertain submits reuse key, concurrent submits send once, refresh retains failed/unknown Run without new submission", async () => {
  const f = fixture(), wait = deferred(); let count = 0;
  f.api.submit = (...args) => { f.calls.push(["submit", ...args]); count++; return wait.promise; };
  const pending = f.controller.submit(); await f.controller.submit(); assert.equal(count, 1);
  wait.reject(new Error("network")); await pending; assert.equal(f.controller.getSnapshot().uncertain, true);
  f.api.submit = async (...args) => { f.calls.push(["submit", ...args]); return detail(2); };
  await f.controller.submit(); assert.deepEqual(f.calls.filter(item => item[0] === "submit").map(item => item[2].idempotencyKey), ["key-1", "key-1"]);
  for (const status of ["unknown", "failed"]) {
    const value = detail(2); value.analysis.status = status; value.suggestion = null;
    // Re-open a fresh controller because a previously settled valid suggestion is immutable.
    const other = fixture(); other.current = value; await other.controller.open("analysis-1"); await other.controller.refresh();
    assert.equal(other.controller.getSnapshot().detail.analysis.status, status);
    assert.equal(other.calls.filter(item => item[0] === "submit").length, 0); assert.equal(other.calls.filter(item => item[0] === "refresh").length, 1);
  }
});

test("all late analysis/review/report responses cannot publish after dispose or permission revalidation", async () => {
  for (const action of ["list", "open", "submit", "refresh", "save", "reviews", "reviewVersion", "report"]) {
    for (const revoke of [false, true]) {
      const f = fixture(); await f.controller.open("analysis-1"); await f.controller.save();
      const wait = deferred(), method = { list: "list", open: "detail", submit: "submit", refresh: "refresh", save: "review", reviews: "reviews", reviewVersion: "reviewVersion", report: "createReport" }[action];
      f.api[method] = () => wait.promise;
      const pending = action === "open" ? f.controller.open("analysis-1") : action === "reviewVersion" ? f.controller.reviewVersion(1)
        : action === "submit" ? f.controller.newRequest() : f.controller[action]();
      const before = f.controller.getSnapshot().detail;
      assert.notEqual(f.controller.getSnapshot().pending, null, action);
      if (revoke) f.controller.update(document, { ...access, operate: false }); else f.controller.dispose();
      wait.resolve(action === "list" ? { items: [detail().analysis], total: 1, page: 1, pageSize: 20 } : action === "report" ? report(detail(), version()) : detail());
      await pending; assert.equal(f.reports.length, 0); assert.equal(f.controller.getSnapshot().pending, null);
      assert.equal(f.controller.getSnapshot().detail, revoke ? before : null);
    }
  }
});

test("a new identity session recovers saved analysis and human versions only by server reads", async () => {
  const f = fixture(); await f.controller.open("analysis-1"); await f.controller.save(); f.controller.dispose();
  const next = createAnalysisController({ api: f.api, enterpriseId: "enterprise-1", document: { ...document, revision: f.current.source.revision, draft: f.current.source.draft }, access });
  assert.equal(next.getSnapshot().detail, null); await next.start(); assert.equal(next.getSnapshot().page.items[0].reviewRevision, 1);
  assert.equal(next.getSnapshot().detail.analysis.id, "analysis-1"); assert.ok(next.getSnapshot().editor);
  assert.equal(next.getSnapshot().detail.review.revision, 1); await next.reviews(); await next.reviewVersion(1);
  assert.equal(next.getSnapshot().selectedReview.confirmedBy, "member-1");
  const source = ["state.ts", "api.ts", "panel.tsx"].map(name => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(source, /localStorage|sessionStorage|dangerouslySetInnerHTML|fetch\(/);
});

test("401 clears private cache while 403 preserves same-identity edits; view loss prevents actions", async () => {
  const f = fixture(); await f.controller.open("analysis-1"); f.controller.edit(clone(content));
  f.api.review = async () => { throw { status: 403 }; }; await f.controller.save(); assert.equal(f.controller.getSnapshot().editor.summary, content.summary);
  f.api.detail = async () => { throw { status: 401 }; }; await f.controller.open("analysis-1");
  assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().editor, null);
  f.controller.update(document, { ...access, view: false }); const count = f.calls.length;
  await f.controller.submit(); await f.controller.list(); assert.equal(f.calls.length, count);
});

test("foreign scope, wrong source/review versions and changed immutable suggestions fail closed", async () => {
  for (const alter of [value => value.analysis.enterpriseId = "foreign", value => value.analysis.recordId = "foreign",
    value => value.source.revision = 99, value => value.analysis.id = "foreign", value => value.analysis.reviewRevision = 1]) {
    const f = fixture(); alter(f.current); await f.controller.open("analysis-1"); assert.equal(f.controller.getSnapshot().detail, null);
  }
  const f = fixture(); await f.controller.open("analysis-1"); const original = f.controller.getSnapshot().detail;
  f.current.suggestion.summary = "changed"; await f.controller.refresh(); assert.equal(f.controller.getSnapshot().detail, original);
});

test("saved input boundaries count UTF-8 and UTF-16 and never trim or truncate", async () => {
  assert.equal(analysisInputIssue(draft("a".repeat(6000))), "");
  assert.equal(analysisInputIssue(draft("汉".repeat(60000))), "");
  for (const value of [draft("a".repeat(60001)), draft("汉".repeat(60001)), draft("😀".repeat(30001)), draft(" "), draft("\ud800")]) assert.ok(analysisInputIssue(value));
  const fields = draft("a"); fields.fields[0].value = "汉".repeat(1400); assert.ok(analysisInputIssue(fields));
  const combined = draft("汉".repeat(60000)); combined.fields[0].value = "b".repeat(3000); assert.equal(analysisInputIssue(combined), "");
  const f = fixture(); f.controller.update({ ...document, draft: draft("汉".repeat(60001)) }, access); await f.controller.submit(); assert.equal(f.calls.length, 0);
});

test("SDK adapter uses original routes, body shape, abort signals and SideEffectFence for every method", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  let denied = 0;
  const sdk = async (...args) => { calls.push(args); return {}; };
  const api = createTradeAnalysisApi(sdk, fence, () => denied++), signal = new AbortController().signal;
  await api.submit("record /1", { enterpriseId: "ent 1", expectedRevision: 2, idempotencyKey: "key-1" }, signal);
  await api.list("ent 1", "record /1", 2, 20, signal); await api.detail("ent 1", "record /1", "analysis /1", signal);
  await api.refresh("ent 1", "record /1", "analysis /1", signal);
  await api.review("record /1", "analysis /1", { enterpriseId: "ent 1", expectedReviewRevision: 0, review: content }, signal);
  await api.reviews("ent 1", "record /1", "analysis /1", 1, 20, signal); await api.reviewVersion("ent 1", "record /1", "analysis /1", 2, signal);
  assert.ok(calls.every(item => item[0].includes("record%20%2F1/analyses") && item[1].signal === signal));
  assert.match(calls[1][0], /enterpriseId=ent\+1&page=2&pageSize=20/); assert.match(calls[6][0], /reviews\/2\?enterpriseId/);
  assert.deepEqual(JSON.parse(calls[3][1].body), { enterpriseId: "ent 1" });
  const wait = deferred(), lateApi = createTradeAnalysisApi(() => wait.promise, fence, () => denied++);
  const pending = lateApi.detail("e", "r", "a"); fence.invalidate(); fence.activate(); wait.resolve({});
  await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0);
  const rejectApi = createTradeAnalysisApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(rejectApi.list("e", "r", 1, 20)); assert.equal(denied, 1); assert.throws(() => fence.begin());
  fence.activate(); const deniedWait = deferred(), oldApi = createTradeAnalysisApi(() => deniedWait.promise, fence, () => denied++);
  const old = oldApi.detail("e", "r", "a"); fence.invalidate(); fence.activate(); deniedWait.reject({ status: 401 });
  await assert.rejects(old, error => error.code === "UI_RESPONSE_STALE"); assert.equal(denied, 1, "late denial never invalidates the new identity");
});

test("pure report projection is bounded, source-exact, detached and preserves v1/v2 data and applicable recognition", () => {
  const base = baseReport(), input = projection(), before = JSON.stringify({ base, input });
  const result = buildAnalysisReportSnapshot(base, input);
  assert.equal(result.formatVersion, 3); assert.match(result.title, /待人工核实，不构成合规结论/);
  assert.equal(JSON.stringify({ base, input }), before); result.analysis.review.summary = "changed"; assert.equal(input.review.summary, content.summary);
  const recognition = { id: "recognition-1", runId: "recognition-run", traceId: "recognition-trace", promptVersion: "itrade-trade-recognition/v1",
    sourceRevision: 1, reviewedRevision: 2, appliesToSelectedRevision: true, suggestion: { documentType: "contract", summary: "识别摘要", fields: [{ id: "f", label: "金额", value: "100", quote: "100", occurrence: 1, start: 0, end: 3 }] },
    review: { documentType: "contract", summary: "人工识别摘要", fields: [{ id: "f", label: "金额", value: "100" }] } };
  const value = detail(2), v2 = baseReport(value.source, recognition);
  assert.deepEqual(buildAnalysisReportSnapshot(v2, projection(value)).recognition, recognition);
  for (const alter of [value => value.sourceRevision = 2, value => value.suggestion.items[0].quote = "fabricated",
    value => value.suggestion.items[0].occurrence = 2, value => value.review.items[0].kind = "observation",
    value => value.review.items.push(clone(value.review.items[0])), value => value.secret = "must-not-leak",
    value => value.review.revision = 0, value => value.suggestion.items[0].start = 0]) {
    const bad = projection(); alter(bad); assert.throws(() => buildAnalysisReportSnapshot(base, bad));
  }
});

test("view has honest waiting/read-only states, escaped content, native labels and responsive local rules", async () => {
  const f = fixture(); assert.match(f.html(), /尚无已保存分析/);
  const empty = renderToStaticMarkup(React.createElement(AnalysisPanel, { ...f.props, document: null })); assert.match(empty, /请先选择/);
  const denied = renderToStaticMarkup(React.createElement(AnalysisPanel, { ...f.props, permissions: { ...permissions, view: false } })); assert.doesNotMatch(denied, /历史原文/);
  await f.controller.open("analysis-1"); f.controller.edit({ ...clone(content), summary: "<script>bad</script>" });
  assert.ok(f.html().includes("&lt;script&gt;bad&lt;/script&gt;")); assert.match(f.html(), /<label>人工摘要<textarea/);
  assert.match(f.html({ permissions: { ...permissions, operate: false } }), /<fieldset disabled=""/);
  assert.match(f.html({ readRunAllowed: false }), /缺少模型运行读取权限/);
  const wait = deferred(); f.api.review = () => wait.promise; const pending = f.controller.save();
  assert.match(f.html(), /正在等待保存完成/); assert.doesNotMatch(f.html(), /人工确认已由系统追加/); wait.reject(new Error("offline")); await pending;
  const css = readFileSync(new URL("./analysis.module.css", import.meta.url), "utf8"); assert.match(css, /max-width: 600px/); assert.match(css, /focus-visible/); assert.match(css, /min-width: 0/);
  const select = renderToStaticMarkup(React.createElement(SavedSourceAnalysisPanel, { ...f.props, versions: [{ revision: 1, draft: draft("history"), createdAt: "2026-11-28T00:00:00Z" }] }));
  assert.match(select, /历史已保存版本 1/); assert.doesNotMatch(select, /<input[^>]*type="number"/);
});
