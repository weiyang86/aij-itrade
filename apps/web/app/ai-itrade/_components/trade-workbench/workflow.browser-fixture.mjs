// Component lifecycle doubles only: no HTTP, database, file service or real model calls.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { TradeDocumentsPanel } from "./trade-documents-panel.tsx";
import { TradeReportsPanel } from "./trade-reports-panel.tsx";
import styles from "./trade-workbench.module.css";

const root = createRoot(document.getElementById("root")), results = [], calls = [];
const clone = value => structuredClone(value);
const time = "2026-12-02T00:00:00Z", sourceText = "100 USD，发运前核对交付资料。";
const draft = { documentType: "contract", text: sourceText, fields: [{ id: "amount", label: "金额", value: "100 USD", provenance: "manual" }] };
const record = { id: "record-1", enterpriseId: "enterprise-1", ownerMemberId: "member-1", revision: 2, sourceMode: "text", file: null,
  draft, step: 2, synthetic: true, createdAt: time, updatedAt: time };
const summary = { id: "recognition-1", recordId: record.id, enterpriseId: record.enterpriseId, sourceRevision: 2, sourceIsCurrent: true,
  requestedByCurrentMember: true, runId: "run-1", status: "succeeded", promptVersion: "itrade-trade-recognition/v1", parseErrorCode: null,
  reviewedRevision: null, createdAt: time, updatedAt: time };
const recognitionDetail = { recognition: summary, suggestion: { documentType: "contract", summary: "合成识别摘要", fields: [{ id: "amount", label: "金额", value: "100 USD", quote: "100 USD", start: 0, end: 7, occurrence: 1 }] }, review: null, reviewerMemberId: null, traceId: "trace-1" };
const analysisSummary = { ...summary, id: "analysis-1", promptVersion: "itrade-trade-analysis/v1", reviewRevision: 0 };
delete analysisSummary.reviewedRevision;
const analysisDetail = { analysis: analysisSummary, source: { revision: 2, draft }, suggestion: { documentType: "contract", summary: "合成分析摘要", items: [
  { id: "business", kind: "observation", title: "交易金额核对", detail: "人工核对金额", quote: "100 USD", start: 0, end: 7, occurrence: 1 },
  { id: "logistics", kind: "logistics-check", title: "物流资料核对", detail: "人工核对交付资料", quote: "100 USD", start: 0, end: 7, occurrence: 1 },
] }, review: null, traceId: "trace-2" };
const page = (items, n = 1) => ({ items, total: items.length, page: n, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() { for (let i = 0; i < 5; i++) await tick(); }
const assert = (value, message) => { if (!value) throw new Error(message); };
const visible = node => !!node && node.getClientRects().length > 0;
const button = (label, container = document) => { const node = [...container.querySelectorAll("button")].find(item => visible(item) && item.textContent === label); assert(node, `Missing visible button ${label}`); return node; };
const section = label => document.querySelector(`section[aria-label="${label}"]`);
async function step(n) { document.querySelectorAll('nav[aria-label="贸易文档处理步骤"] button')[n - 1].click(); await settle(); }
function reveal(node) { for (let ancestor = node?.parentElement; ancestor; ancestor = ancestor.parentElement) if (ancestor.tagName === "DETAILS") ancestor.open = true; }
function fill(node, value) { assert(node, "Missing input"); reveal(node); Object.getOwnPropertyDescriptor(node instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, "value").set.call(node, value); node.dispatchEvent(new Event("input", { bubbles: true })); }
function fixture() {
  let stored = clone(record), openedPdf = 0, archived = false;
  const api = {
    list: async (_enterprise, n) => { calls.push(["documents.list", n]); return page(archived ? [] : [clone(stored)], n); },
    read: async (_enterprise, id) => { calls.push(["documents.read", id]); return clone({ ...stored, id }); },
    create: async input => { calls.push(["documents.create", input]); stored = { ...stored, draft: clone(input.draft), revision: 1, step: input.step }; return clone(stored); },
    update: async (_id, input) => { calls.push(["documents.update", input]); stored = { ...stored, draft: clone(input.draft), revision: input.expectedRevision + 1, step: input.step }; return clone(stored); },
    delete: async (id, input) => { calls.push(["documents.delete", id, input]); archived = true; return { id, enterpriseId: input.enterpriseId, revision: input.expectedRevision, status: "archived" }; },
    versions: async () => [{ revision: 1, draft: { ...clone(draft), text: "旧版本原文" }, step: 2, actorMemberId: "member-1", createdAt: time }],
    download: async () => { throw { status: 403 }; },
  };
  const recognitionApi = {
    list: async () => { calls.push(["recognition.list"]); return page([clone(summary)]); },
    detail: async () => { calls.push(["recognition.detail"]); return clone(recognitionDetail); },
    submit: async () => { calls.push(["recognition.submit"]); return clone(recognitionDetail); },
    refresh: async () => clone(recognitionDetail), review: async () => { throw { status: 409 }; },
  };
  const analysisApi = {
    list: async () => { calls.push(["analysis.list"]); return page([clone(analysisSummary)]); },
    detail: async () => { calls.push(["analysis.detail"]); return clone(analysisDetail); },
    submit: async () => { calls.push(["analysis.submit"]); return clone(analysisDetail); },
    refresh: async () => clone(analysisDetail), review: async () => { throw { status: 409 }; },
    reviews: async () => page([]), reviewVersion: async () => null,
  };
  const reports = { api: { list: async () => page([]), read: async () => null, create: async () => null, download: async () => null } };
  const props = { enterprise: { id: record.enterpriseId, name: "合成贸易企业" }, api, sessionKey: crypto.randomUUID(), permissions: { view: true, operate: true, export: true },
    initialRecordId: record.id, recognition: { api: recognitionApi, executeAllowed: true, readRunAllowed: true }, analysis: { api: analysisApi, executeAllowed: true, readRunAllowed: true }, reports,
    onOpenPdfImport: () => { openedPdf++; } };
  return { props, api, recognitionApi, analysisApi, pdfCount: () => openedPdf };
}
function mount(props) { flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(TradeDocumentsPanel, props)))); }
async function scenario(name, action) { try { await action(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, message: error.message }); } }

async function run() {
  await scenario("steps load owners on first visit and retain them without repeat requests or source changes", async () => {
    const f = fixture(); mount(f.props); await settle();
    assert(section("AI贸易文本识别与人工更正"), "Current recognition owner missing");
    assert(!section("贸易分析建议与人工确认") && !section("企业文档人工复核报告"), "Unvisited owners fetched on initial load");
    for (const n of [1, 2, 3, 4, 5, 2]) await step(n);
    const before = calls.length;
    for (const n of [1, 2, 3, 4, 5, 2]) await step(n);
    assert(calls.length === before, "Navigation requested service data");
    assert(![...document.querySelectorAll("button")].some(node => visible(node) && node.textContent === "仅保存本页"), "Browsing dirtied the saved source");
    assert(!visible(section("贸易分析建议与人工确认")) && !visible(section("企业文档人工复核报告")), "Inactive panels visible");
  });
  await scenario("recognition dirty input and editor DOM survive step changes; record switching stays locked", async () => {
    const f = fixture(); mount(f.props); await settle(); await step(2);
    section("AI贸易文本识别与人工更正").querySelector('ul button').click(); await settle();
    const editor = section("AI贸易文本识别与人工更正").querySelector("fieldset textarea"); fill(editor, "识别未保存输入"); await settle();
    await step(3); await step(5); await step(2);
    assert(section("AI贸易文本识别与人工更正").querySelector("fieldset textarea") === editor && editor.value === "识别未保存输入", "Recognition editor remounted or lost input");
    document.querySelector("#trade-tab-library").click(); await settle();
    assert(button("新建文档").disabled && document.querySelector(`.${styles.recordList} button`).disabled, "Dirty nested editor allows record replacement");
    document.querySelector("#trade-tab-work").click(); await settle();
    button("确认人工复核并保存文档新版本").click(); await settle();
    assert(editor.value === "识别未保存输入" && section("AI贸易文本识别与人工更正").textContent.includes("输入仍保留"), "409 discarded recognition input");
  });
  await scenario("business/risk share one analysis controller and preserve all manual items through 409", async () => {
    const f = fixture(); mount(f.props); await settle(); await step(3);
    section("贸易分析建议与人工确认").querySelector('ul button').click(); await settle();
    const analysis = section("贸易分析建议与人工确认"), editor = analysis.querySelector('textarea[aria-label="人工分析摘要"]');
    reveal(editor);
    assert(visible(analysis.querySelector('input[aria-label="人工分析条目标题 business"]')) && !visible(analysis.querySelector('input[aria-label="人工分析条目标题 logistics"]')), "Business stage projection incorrect");
    fill(editor, "分析未保存输入"); await settle(); const before = calls.length; await step(4);
    assert(analysis.querySelector('textarea[aria-label="人工分析摘要"]') === editor && editor.value === "分析未保存输入", "Analysis editor remounted");
    assert(visible(analysis.querySelector('input[aria-label="人工分析条目标题 business"]')) && visible(analysis.querySelector('input[aria-label="人工分析条目标题 logistics"]')), "Legacy facts and logistics checks must remain available in risk stage");
    assert(!visible(analysis.querySelector('button[aria-label="新建一次贸易分析（可能计费）"]')), "Risk stage offers duplicate submit");
    assert(calls.length === before && /不(代表|表示)没有风险/.test(analysis.textContent), "Risk switch requested model or faked safety");
    button("确认并追加人工版本").click(); await settle(); assert(editor.value === "分析未保存输入", "409 lost analysis input");
    await step(3); assert(editor.value === "分析未保存输入", "Back to business lost manual input");
  });
  await scenario("an uncertain explicit new analysis cannot silently save an older successful analysis", async () => {
    const f = fixture();
    f.api.versions = async () => [{ revision: 2, draft: clone(draft), step: 2, actorMemberId: "member-1", createdAt: time }];
    f.analysisApi.submit = async () => { calls.push(["analysis.uncertain-submit"]); throw new Error("Synthetic lost response"); };
    mount(f.props); await settle(); await step(3);
    const analysis = section("贸易分析建议与人工确认"), reanalyze = [...analysis.querySelectorAll("button")].find(node => node.textContent === "重新分析此文档（可能产生费用）");
    reveal(reanalyze); reanalyze.click(); await settle();
    await step(5);
    const reports = section("企业文档人工复核报告"), save = reports.querySelector('button[aria-label="保存分析草稿与报告"]');
    assert(save.disabled && reports.textContent.includes("文档或分析有待处理内容"), "An unconfirmed new request silently exposed the old result as saveable");
    assert(calls.filter(call => call[0] === "analysis.uncertain-submit").length === 1, "The uncertain paid request was automatically retried");
  });
  await scenario("report save and Word effects are fenced by actual React permission changes", async () => {
    const title = "贸易分析建议报告 / 待人工核实，不构成合规结论";
    const review = { summary: "合成分析摘要", items: analysisDetail.suggestion.items.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })),
      revision: 1, confirmedBy: "member-1", confirmedAt: time };
    const saved = { ...clone(analysisDetail), analysis: { ...clone(analysisSummary), reviewRevision: 1 }, review };
    const report = { id: "report-3", recordId: record.id, enterpriseId: record.enterpriseId, sourceRevision: 2, format: "json", formatVersion: 3,
      title, synthetic: true, createdBy: "member-1", createdAt: time, analysisId: analysisSummary.id, analysisRevision: 1,
      snapshot: { title, format: "json", formatVersion: 3, enterprise: { id: record.enterpriseId, name: "合成贸易企业", synthetic: true },
        source: { recordId: record.id, sourceRevision: 2, sourceMode: "text", versionActorMemberId: "member-1", versionCreatedAt: time, step: 2, draft, originalFile: null },
        analysis: { id: analysisSummary.id, sourceRevision: 2, runId: analysisSummary.runId, traceId: "trace-2", promptVersion: analysisSummary.promptVersion,
          suggestion: saved.suggestion, review }, createdBy: "member-1", createdAt: time } };
    for (const stage of ["save", "word"]) {
      const gate = deferred(); let downloaded = 0, started = false;
      const props = { sessionKey: `report-fence-${stage}`, document: record, documentsApi: { versions: async () => [{ revision: 2, draft }] },
        permissions: { view: true, operate: true, export: true }, onExport: () => { downloaded++; },
        analyses: { list: async () => page([saved.analysis]), detail: async () => clone(saved) },
        api: { list: async () => page(stage === "word" ? [report] : []), read: async () => clone(report),
          create: async () => { started = true; await gate.promise; return clone(report); },
          word: async () => { started = true; await gate.promise; return { bytes: new Uint8Array([80, 75]) }; } } };
      const mountReport = value => flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(TradeReportsPanel, value))));
      mountReport(props); await settle(); button(stage === "save" ? "保存报告" : "下载 Word 报告").click(); await settle();
      assert(started, "Primary report operation did not start");
      mountReport({ ...props, permissions: { view: true, operate: stage !== "save", export: stage !== "word" } }); await settle();
      gate.resolve(); await settle();
      assert(downloaded === 0, "A late Word response reached the browser sink after export revocation");
      if (stage === "save") assert(!section("已保存报告详情"), "A late save response published after operate revocation");
      else assert(button("下载 Word 报告").disabled, "Export revocation left Word enabled");
    }
  });
  await scenario("in-flight recognition stays mounted and blocks record replacement while other steps remain browsable", async () => {
    const f = fixture(), wait = deferred(); f.recognitionApi.detail = () => wait.promise;
    mount(f.props); await settle(); await step(2); section("AI贸易文本识别与人工更正").querySelector('ul button').click(); await settle();
    const panel = section("AI贸易文本识别与人工更正"); await step(4); document.querySelector("#trade-tab-library").click(); await settle();
    assert(button("新建文档").disabled, "In-flight editor can be replaced");
    wait.resolve(clone(recognitionDetail)); await settle(); document.querySelector("#trade-tab-work").click(); await settle(); await step(2);
    assert(section("AI贸易文本识别与人工更正") === panel && panel.querySelector("fieldset"), "In-flight result lost on navigation");
  });
  await scenario("PDF entry only opens existing host; source lock, text dirty, readonly and busy refuse it", async () => {
    const submissionsBefore = calls.filter(row => row[0].includes("submit")).length;
    const f = fixture(); mount({ ...f.props, initialRecordId: undefined }); await settle();
    button("打开 PDF 导入").click(); assert(f.pdfCount() === 1 && calls.filter(row => row[0].includes("submit")).length === submissionsBefore, "PDF entry performed processing");
    fill(document.querySelector(`.${styles.stageRegion}:not([hidden]) textarea`), "人工文本仍保留"); await settle(); assert(button("打开 PDF 导入").disabled, "Dirty text permits departure");
    mount({ ...f.props, initialRecordId: undefined, permissions: { view: true, operate: false, export: true } }); await settle(); assert(button("打开 PDF 导入").disabled, "Readonly PDF entry enabled");
    const fixed = fixture(); mount(fixed.props); await settle(); await step(1);
    assert(![...document.querySelectorAll("button")].some(node => visible(node) && node.textContent === "打开 PDF 导入"), "Fixed source PDF entry enabled");
    const pending = fixture(), wait = deferred(); pending.api.list = () => wait.promise; mount({ ...pending.props, initialRecordId: undefined }); await settle();
    assert(button("打开 PDF 导入").disabled, "Busy PDF entry enabled"); wait.resolve(page([])); await settle();
  });
  await scenario("same identity permission loss keeps manual input; changed identity removes it and drops late results", async () => {
    const f = fixture(); mount(f.props); await settle(); await step(2); section("AI贸易文本识别与人工更正").querySelector('ul button').click(); await settle();
    const editor = section("AI贸易文本识别与人工更正").querySelector("fieldset textarea"); fill(editor, "撤写权限仍保留"); await settle();
    mount({ ...f.props, permissions: { view: true, operate: false, export: true } }); await settle();
    assert(editor.value === "撤写权限仍保留" && editor.closest("fieldset").disabled, "Operate revocation lost input or allowed edit");
    const pending = fixture(), wait = deferred(); pending.recognitionApi.detail = () => wait.promise;
    mount(pending.props); await settle(); await step(2); section("AI贸易文本识别与人工更正").querySelector('ul button').click(); await settle();
    const next = fixture(); mount({ ...next.props, enterprise: { id: "enterprise-2", name: "新企业" }, initialRecordId: undefined }); await settle();
    wait.resolve({ ...clone(recognitionDetail), suggestion: { ...clone(recognitionDetail.suggestion), summary: "OLD-LATE-PRIVATE" } }); await settle();
    assert(!document.getElementById("root").textContent.includes("撤写权限仍保留"), "Identity/enterprise change leaked input");
    assert(!document.getElementById("root").textContent.includes("OLD-LATE-PRIVATE"), "Late old identity response leaked");
  });
  await scenario("main source text survives navigation and CAS conflict; fixed file source cannot become pasted text", async () => {
    const f = fixture(); f.api.update = async (_id, input) => { calls.push(["source.conflict", input]); throw { status: 409 }; };
    mount(f.props); await settle(); await step(1);
    const editor = document.querySelector(`.${styles.stageRegion}:not([hidden]) textarea`); fill(editor, "主文档未保存输入"); await settle();
    await step(3); await step(5); await step(1); assert(editor.value === "主文档未保存输入", "Main text lost across steps");
    button("保存并进入 AI 识别").click(); await settle();
    assert(editor.value === "主文档未保存输入" && button("保存并进入 AI 识别").disabled, "CAS conflict lost input or allowed resave");
    assert(calls.at(-1)[0] === "source.conflict" && calls.at(-1)[1].expectedRevision === 2, "CAS revision changed");
    const fixed = fixture(), fileRecord = { ...clone(record), sourceMode: "file", file: { id: "file-1", originalName: "原始贸易.pdf", size: 20, mimeType: "application/pdf", status: "active" } };
    fixed.api.read = async () => fileRecord; mount(fixed.props); await settle(); await step(1);
    assert(button("粘贴文本").disabled && !document.querySelector('input[type="file"]') && ![...document.querySelectorAll("button")].some(node => visible(node) && node.textContent === "打开 PDF 导入"), "File association can be replaced or conflated with pasted source");
  });
  await scenario("saved document deletion requires customer confirmation and clears selection only after original archive response", async () => {
    const state = fixture(); mount(state.props); await settle(); document.querySelector("#trade-tab-library").click(); await settle();
    const count = () => calls.filter(call => call[0] === "documents.delete").length;
    const before = count(); button("删除文档").click(); await settle();
    assert(count() === before && document.body.textContent.includes("历史版本和原文件按系统记录保留"), "Opening confirmation deleted data or lost retention explanation");
    button("保留文档").click(); await settle(); assert(count() === before, "Cancel deleted the document");
    button("删除文档").click(); await settle(); button("确认删除").click(); await settle();
    assert(count() === before + 1 && document.getElementById("root").textContent.includes("文档已从可选列表移除"), "Archive did not complete once");
    assert(!document.querySelector(`.${styles.recordList}`), "Archived document remains selectable");
    const call = calls.filter(value => value[0] === "documents.delete").at(-1);
    assert(call[1] === record.id && call[2].expectedRevision === record.revision, "Deletion lost expected revision");
    document.querySelector("#trade-tab-work").click(); await settle();
    assert(document.querySelector(`.${styles.stageRegion}:not([hidden]) textarea`).value === "", "Deleted record remains selected");
  });
  await scenario("old-source report and root evidence slot remain reachable and stable while navigating", async () => {
    const f = fixture(), title = "人工复核报告 / 未进行AI识别或风险分析";
    const oldReport = { id: "report-1", recordId: record.id, enterpriseId: record.enterpriseId, sourceRevision: 1, format: "json", formatVersion: 1,
      title, synthetic: true, createdBy: "member-1", createdAt: time, snapshot: { title, format: "json", formatVersion: 1,
        enterprise: { id: record.enterpriseId, name: "保存时企业", synthetic: true }, source: { recordId: record.id, sourceRevision: 1,
          sourceMode: "text", versionActorMemberId: "member-1", versionCreatedAt: time, step: 2, draft: { ...clone(draft), text: "旧版本报告原文" }, originalFile: null }, createdBy: "member-1", createdAt: time } };
    f.props.reports.api.list = async () => page([oldReport]); f.props.reports.api.read = async () => oldReport;
    f.props.reports.renderEvidence = report => React.createElement("section", { "aria-label": "原证据宿主插槽" }, `证据源版本 ${report.sourceRevision}`);
    mount(f.props); await settle(); await step(5);
    section("企业文档人工复核报告").querySelector('ul button').click(); await settle();
    const details = section("已保存报告详情"), evidence = section("原证据宿主插槽");
    assert(details.textContent.includes("旧版本报告原文") && evidence.textContent === "证据源版本 1", "Old report substituted current source or lost evidence");
    const before = calls.length; await step(2); await step(5);
    assert(section("已保存报告详情") === details && section("原证据宿主插槽") === evidence && calls.length === before, "Report/evidence remounted or requested during navigation");
  });
  const layout = fixture(); layout.props.enterprise.name = "超长企业名称".repeat(35); mount(layout.props); await settle(); await step(3);
  section("贸易分析建议与人工确认").querySelector('ul button').click(); await settle(); await step(4);
  window.__workflowLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    stepScroller: getComputedStyle(document.querySelector(`.${styles.steps}`)).overflowX,
    overflow: [...document.querySelectorAll("#root *")].filter(e => visible(e) && !e.closest(`.${styles.steps}`) && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map(e => e.tagName) });
  window.__workflowResults = results; window.__workflowCalls = calls; document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__workflowResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
