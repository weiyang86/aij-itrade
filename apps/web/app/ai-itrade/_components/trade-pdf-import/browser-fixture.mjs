/* global __TRADE_PDF_SAMPLES__ */
// Component-only ReactDOM doubles. Samples are injected from A's actual producer by the runner.
// No app route, session, database, upload endpoint or model is started here.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { TradePdfImportPanel } from "./panel.tsx";

const samples = __TRADE_PDF_SAMPLES__, enterpriseId = samples.summary.enterpriseId;
const root = createRoot(document.getElementById("root")), results = [], calls = [], opened = [];
const upload = { ...samples.summary.file, status: "active" };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() { await tick(); await tick(); await tick(); }
const assert = (value, message) => { if (!value) throw new Error(message); };
const text = () => document.getElementById("root").textContent;
function button(label) { const result = [...document.querySelectorAll("button")].find(b => b.textContent === label); assert(result, `Missing ${label}`); return result; }
function select(label, value) { const node = document.querySelector(`select[aria-label="${label}"]`); assert(node, `Missing select ${label}`); node.value = value; node.dispatchEvent(new Event("change", { bubbles: true })); }
function apiFor(id = enterpriseId, overrides = {}) {
  return {
    list: async () => { calls.push("list"); return { ...samples.list, items: samples.list.items.map(row => ({ ...row, enterpriseId: id })) }; },
    preview: async input => { calls.push(["preview", input]); return { ...samples.preview, documentType: input.documentType }; },
    create: async input => { calls.push(["create", input]); return { ...samples.summary, enterpriseId: id, documentType: input.documentType }; },
    read: async () => ({ ...samples.summary, enterpriseId: id }), source: async () => ({ ...samples.detail, enterpriseId: id }), ...overrides,
  };
}
function mount(identityKey, api = apiFor(), patch = {}) {
  const props = { identityKey, api, enterprise: { id: enterpriseId, name: "合成测试企业" }, permissions: { view: true, operate: true },
    existingFiles: [upload], upload: async () => upload, onOpenRecord: id => opened.push(id), ...patch };
  flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(TradePdfImportPanel, props))));
}
async function prepare(identityKey, api = apiFor(), patch = {}) {
  mount(identityKey, api, patch); await settle(); select("已有本人PDF", upload.id); await settle(); button("提取文字与原页码").click(); await settle();
}
async function scenario(name, action) { try { await action(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, message: error.message }); } }

async function run() {
  await scenario("StrictMode startup, explicit preview/confirm, exact original-record callback", async () => {
    calls.length = 0; opened.length = 0; await prepare("flow");
    assert(text().includes("文字已提取，尚未导入") && !calls.some(row => row[0] === "create"), "Preview created a record");
    select("预览原PDF页码", "2"); await settle(); assert(document.querySelector("pre").textContent === samples.preview.content.slice(30, 53), "Page 2 was guessed");
    button("确认导入原贸易文档").click(); await settle();
    assert(calls.filter(row => row[0] === "create").length === 1, "Explicit confirm missing or duplicated");
    const input = calls.find(row => row[0] === "create")[1];
    assert(Object.keys(input).sort().join() === ["enterpriseId", "fileAssetId", "documentType", "expectedChecksum", "idempotencyKey"].sort().join(), "Raw content submitted");
    button("打开原记录：识别 / 复核 / 历史 / 报告").click();
    assert(opened.length === 1 && opened[0] === samples.summary.recordId, "Wrong original record");
    assert(text().includes("识别：待原记录流程确认") && text().includes("报告保存：待原记录流程确认"), "Unverified downstream stage claimed");
  });
  await scenario("original upload callback only uploads; no implicit extraction or import", async () => {
    let uploaded = 0, extracted = 0; mount("upload", apiFor(enterpriseId, { preview: async () => { extracted++; return samples.preview; } }), { upload: async file => { uploaded++; assert(file.name === "fixture.pdf", "File missing"); return upload; } }); await settle();
    const input = document.querySelector('input[type="file"]'), transfer = new DataTransfer(); transfer.items.add(new File(["%PDF-synthetic"], "fixture.pdf", { type: "application/pdf" }));
    input.files = transfer.files; input.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    assert(uploaded === 1 && extracted === 0 && text().includes("尚未提取或导入贸易文档"), "Upload misreported as import");
  });
  await scenario("same identity enterprise switch removes prior preview before stale success", async () => {
    const wait = deferred(); mount("enterprise", apiFor(enterpriseId, { preview: () => wait.promise })); await settle(); select("已有本人PDF", upload.id); await settle(); button("提取文字与原页码").click(); await settle();
    mount("enterprise", apiFor("enterprise-B"), { enterprise: { id: "enterprise-B", name: "企业B" } });
    assert(!text().includes("已上传：") && !text().includes("合成测试企业"), "Earlier enterprise visible in commit");
    wait.resolve(samples.preview); await settle(); assert(!document.querySelector("pre"), "Late enterprise preview leaked");
  });
  await scenario("identity switch ignores old denial and keeps new account usable", async () => {
    const wait = deferred(); mount("old-identity", apiFor(enterpriseId, { preview: () => wait.promise })); await settle(); select("已有本人PDF", upload.id); await settle(); button("提取文字与原页码").click(); await settle();
    mount("new-identity"); assert(!text().includes("已上传："), "Old file visible at identity commit");
    wait.reject({ status: 401 }); await settle(); assert(!text().includes("权限已失效") && !button("刷新导入记录").disabled, "Old denial invalidated new identity");
  });
  await scenario("current 403 clears all private text and blocks further actions", async () => {
    await prepare("denied", apiFor(enterpriseId, { create: async () => { throw { status: 403 }; } })); button("确认导入原贸易文档").click(); await settle();
    assert(text().includes("权限已失效") && !document.querySelector("pre") && !document.querySelector('input[type="file"]'), "Denied private data remained");
  });
  await scenario("409 preserves classification/file and requires fresh extraction", async () => {
    const api = apiFor(enterpriseId, { create: async () => { throw { status: 409 }; } }); await prepare("conflict", api);
    button("确认导入原贸易文档").click(); await settle();
    assert(text().includes("已保留文件与分类") && document.querySelector('select[aria-label="已有本人PDF"]').value === upload.id, "Conflict lost input");
    assert(button("使用同一请求重试确认导入").disabled, "Conflict permits unverified import");
    button("重新提取并核验原文件").click(); await settle(); assert(!button("使用同一请求重试确认导入").disabled, "Reverification cannot recover");
  });
  await scenario("read-only source uses exact saved version/page and missing callback stays disabled", async () => {
    mount("readonly", apiFor(), { permissions: { view: true, operate: false }, onOpenRecord: undefined }); await settle();
    const item = [...document.querySelectorAll("button")].find(node => node.textContent.includes("核验原文与页码")); item.click(); await settle();
    assert(text().includes("只读模式") && button("打开原记录：识别 / 复核 / 历史 / 报告").disabled, "Read-only or missing callback ignored");
    select("已保存原PDF页码", "2"); await settle(); assert(document.querySelector("pre").textContent === samples.detail.content.slice(30, 53), "Saved source page mismatch");
    assert(document.querySelector('input[type="file"]').disabled && button("提取文字与原页码").disabled, "Read-only permits write");
  });
  await scenario("cancelled pending import preserves original key and ignores late success", async () => {
    const wait = deferred(); await prepare("cancel", apiFor(enterpriseId, { create: () => wait.promise })); button("确认导入原贸易文档").click(); await settle();
    button("取消本页等待").click(); await settle(); wait.resolve(samples.summary); await settle();
    assert(text().includes("结果待确认") && !text().includes("已取得原贸易文档记录"), "Cancelled import claimed success");
  });
  await scenario("503 is recoverable, HTML remains text, empty list and unavailable API are explicit", async () => {
    const content = '<img src=x onerror="alert(1)">';
    await prepare("safe", apiFor(enterpriseId, { preview: async () => ({ ...samples.preview, content, pageCount: 1, pages: [{ page: 1, start: 0, end: content.length }] }) }));
    assert(document.querySelector("pre").textContent === content && !document.querySelector("img"), "Unsafe HTML rendered");
    mount("error", apiFor(enterpriseId, { list: async () => { throw { status: 503 }; } })); await settle(); assert(text().includes("暂时无法完成请求"), "503 missing");
    mount("empty", apiFor(enterpriseId, { list: async () => samples.empty })); await settle(); assert(text().includes("暂无可见"), "Empty state missing");
    mount("unwired", undefined, { api: undefined }); await settle(); assert(text().includes("尚未接线"), "Unwired state missing");
  });
  // Long source metadata remains visible for actual 1440/390 viewport inspection.
  const long = "超长贸易文件名称".repeat(50) + ".pdf", source = { ...samples.detail, file: { ...samples.detail.file, originalName: long } };
  mount("layout", apiFor(enterpriseId, { read: async () => ({ ...samples.summary, file: source.file }), source: async () => source }), { enterprise: { id: enterpriseId, name: "超长授权企业名称".repeat(30) } });
  await settle(); [...document.querySelectorAll("button")].find(node => node.textContent.includes("核验原文与页码")).click(); await settle();
  window.__tradePdfLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("#root *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => e.tagName),
    source: !!document.querySelector("pre"), focusRule: [...document.styleSheets].some(s => [...s.cssRules].some(r => r.selectorText?.includes(".workbench :focus-visible") && r.style.outlineStyle === "solid")) });
  window.__tradePdfCalls = () => calls.length;
  window.__tradePdfResults = results; document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__tradePdfResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
