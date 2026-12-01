/* global __EVIDENCE_SAMPLES__ */
// Component-only synthetic transport. Original SideEffectFence and actual React lifecycle.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { TradePdfEvidencePanel } from "./panel.tsx";
import { createTradePdfEvidenceApi } from "./api.ts";
import { SideEffectFence } from "../../_host/side-effect-fence.ts";

const samples = __EVIDENCE_SAMPLES__, root = createRoot(document.getElementById("root")), results = [], calls = [], downloads = [];
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async () => { await tick(); await tick(); await tick(); };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const assert = (condition, message) => { if (!condition) throw Error(message); };
const text = () => document.getElementById("root").textContent;
const button = label => [...document.querySelectorAll("button")].find(b => b.textContent === label);
const binary = () => ({ bytes: new TextEncoder().encode(samples.downloadText), headers: new Headers({ "content-type": "application/json", "content-disposition": `attachment; filename="${samples.manifest.download.originalName}"` }) });
let previousFence;
function mount(identityKey, patch = {}, overrides = {}) {
  previousFence?.invalidate(); const fence = new SideEffectFence(); fence.activate(); previousFence = fence;
  const api = createTradePdfEvidenceApi(async (path, init) => {
    calls.push({ path, signal: init.signal });
    return path.includes("/download?") ? (overrides.download ? overrides.download(init.signal) : binary())
      : (overrides.read ? overrides.read(init.signal) : samples.manifest);
  }, fence, file => downloads.push(file));
  const props = { ...samples.selectors, identityKey, api, permissions: { view: true, export: true }, ...patch };
  flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(TradePdfEvidencePanel, props))));
}
async function scenario(name, action) { try { await action(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, message: error.message }); } }
async function run() {
  await scenario("StrictMode mounts without requests and requires summary plus explicit download", async () => {
    calls.length = 0; downloads.length = 0; mount("flow"); await settle();
    assert(calls.length === 0 && button("下载证据包 JSON").disabled, "Implicit request or download");
    button("读取证据摘要").click(); await settle(); assert(calls.length === 1 && downloads.length === 0, "Read initiated download");
    assert(text().includes(samples.manifest.evidenceDigest.value), "Manifest missing");
    button("下载证据包 JSON").click(); await settle(); assert(downloads.length === 1 && calls.length === 2, "Explicit download missing or repeated");
  });
  await scenario("identity change synchronously clears old digest and aborts late Blob", async () => {
    const wait = deferred(); let signal; mount("old", {}, { download: s => { signal = s; return wait.promise; } });
    button("读取证据摘要").click(); await settle(); button("下载证据包 JSON").click(); await settle(); const before = downloads.length;
    mount("new"); assert(!text().includes(samples.manifest.evidenceDigest.value), "Old digest at identity commit");
    assert(signal.aborted, "Old request not aborted"); wait.resolve(binary()); await settle(); assert(downloads.length === before, "Late old Blob delivered");
  });
  await scenario("record/report switches clear private summary and old denial cannot block new identity", async () => {
    const wait = deferred(); mount("report", {}, { read: () => wait.promise }); button("读取证据摘要").click(); await settle();
    mount("report", { recordId: "other-record", reportId: "other-report" }); assert(!text().includes(samples.manifest.evidenceDigest.value), "Old report retained");
    wait.reject({ status: 401 }); await settle(); assert(!button("读取证据摘要").disabled && !text().includes("身份或文件权限已失效"), "Old denial blocked new scope");
  });
  await scenario("cancel and pagehide clear summary and ignore late success", async () => {
    const wait = deferred(); mount("cancel", {}, { read: () => wait.promise }); button("读取证据摘要").click(); await settle(); button("取消等待").click(); await settle();
    wait.resolve(samples.manifest); await settle(); assert(!text().includes(samples.manifest.evidenceDigest.value), "Cancelled summary leaked");
    mount("pagehide"); button("读取证据摘要").click(); await settle(); window.dispatchEvent(new Event("pagehide")); await settle();
    assert(!text().includes(samples.manifest.evidenceDigest.value), "pagehide retained digest");
  });
  await scenario("unsupported/current denial/read-only remain explicit and never download", async () => {
    mount("unsupported", {}, { read: async () => { throw { status: 422, code: "PDF_EVIDENCE_UNSUPPORTED_SOURCE" }; } });
    button("读取证据摘要").click(); await settle(); assert(text().includes("暂不支持") && button("下载证据包 JSON").disabled, "Unsupported missing");
    mount("denied", {}, { read: async () => { throw { status: 403 }; } }); button("读取证据摘要").click(); await settle();
    assert(button("读取证据摘要").disabled && !text().includes(samples.manifest.evidenceDigest.value), "Denial left data/actions");
    mount("readonly", { permissions: { view: true, export: false } }); button("读取证据摘要").click(); await settle(); assert(button("下载证据包 JSON").disabled, "Read-only export enabled");
  });
  await scenario("server text is escaped, retry keeps selected report and optional unsupported state is disabled", async () => {
    mount("safe", {}, { read: async () => ({ ...samples.manifest, disclaimer: '<img src=x onerror="alert(1)">' }) });
    button("读取证据摘要").click(); await settle(); assert(!document.querySelector("img") && text().includes("<img"), "HTML interpreted");
    mount("failure", {}, { read: async () => { throw { status: 503 }; } }); button("读取证据摘要").click(); await settle(); assert(text().includes("已选报告保持不变"), "Failure loses input intent");
    mount("disabled", { unsupportedMessage: "此保存报告不支持证据包" }); await settle(); assert(button("下载证据包 JSON").disabled, "Unsupported prop ignored");
  });
  mount("layout"); button("读取证据摘要").click(); await settle();
  window.__evidenceResults = results;
  window.__evidenceCalls = () => calls.length;
  window.__evidenceLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("#root *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => e.tagName),
    digest: text().includes(samples.manifest.evidenceDigest.value), focusRule: [...document.styleSheets].some(s => [...s.cssRules].some(r => r.selectorText?.includes(".workbench :focus-visible") && r.style.outlineStyle === "solid")) });
  document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__evidenceResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
