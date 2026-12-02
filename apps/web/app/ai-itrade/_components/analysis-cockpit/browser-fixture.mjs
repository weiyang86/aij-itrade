// Synthetic ReactDOM interaction fixture using the ORIGINAL V2 fixtures/controller.
// This starts no backend or login session and is never HTTP or business acceptance evidence.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AnalysisCockpit } from "./cockpit.tsx";
import { deferred, details, record, snapshot } from "../business-overview-extension/test-fixtures.mjs";

const root = createRoot(document.getElementById("root")), results = [], calls = [], opened = [];
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() { await tick(); await tick(); await tick(); }
const assert = (value, message) => { if (!value) throw new Error(message); };
const text = () => document.getElementById("root").textContent;
const button = label => [...document.querySelectorAll("button")].find(item => item.textContent === label || item.getAttribute("aria-label") === label);
const metric = label => document.querySelector(`.metrics button[aria-label^="${label}："]`);
function apiFor(patch = {}) {
  return {
    overview: async query => { calls.push(["overview", query]); return snapshot({ enterpriseId: query.enterpriseId, days: query.days }); },
    details: async query => { calls.push(["details", query]); return details(query, snapshot({ enterpriseId: query.enterpriseId, days: query.days, asOf: query.asOf })); }, ...patch,
  };
}
function mount(key, api = apiFor(), patch = {}) {
  flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(AnalysisCockpit, {
    api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: key, onOpenRecord: row => opened.push(row),
    questions: React.createElement("section", { "data-question-owner": true }, React.createElement("h2", null, "AI 经营问数"), "原问数 owner 插槽始终可见"), ...patch,
  }))));
}
async function scenario(name, action) {
  try { await action(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, message: error.message }); }
}
async function run() {
  await scenario("StrictMode starts original controller, eight honest metrics and always-visible question owner", async () => {
    mount("startup"); await settle();
    assert(document.querySelectorAll(".metrics button").length === 8, "Missing eight metrics");
    assert(metric("活动草稿").disabled && text().includes("部分统计未接入"), "Unavailable chart presented as complete");
    assert(document.querySelectorAll("h1").length === 1 && text().includes("原问数 owner 插槽始终可见"), "Heading or question slot wrong");
  });
  await scenario("definitions native modal preserves server definitions and dismisses explicitly", async () => {
    button("指标口径").click(); await settle();
    assert(document.querySelector("dialog").open && text().includes("时间字段："), "Native definitions modal missing");
    assert(text().includes("不代表当前有效链接") && text().includes("不代表唯一客户数或成交数"), "Frozen semantics missing");
    button("关闭").click(); await settle(); assert(!document.querySelector("dialog"), "Dialog failed to dismiss");
  });
  await scenario("actual detail action and original pagination preserve server asOf", async () => {
    calls.length = 0; opened.length = 0; metric("营销任务").click(); await settle();
    assert(document.querySelector("dialog").open && document.querySelectorAll("tbody tr").length === 1, "Details absent");
    button("打开记录").click(); assert(opened[0]?.recordId === "record-A", "Original safe record callback absent");
    button("下一页").click(); await settle();
    const requests = calls.filter(call => call[0] === "details");
    assert(requests.length === 2 && requests[1][1].page === 2 && requests.every(call => call[1].asOf === snapshot().asOf), "Pagination or server asOf changed");
    button("关闭").click(); await settle();
  });
  await scenario("window control refresh clears prior metrics and charts synchronously", async () => {
    const waiting = deferred(), api = apiFor(); mount("window", api); await settle();
    api.overview = query => { calls.push(["new-window", query]); return waiting.promise; };
    const select = document.querySelector("select"); select.value = "7"; select.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    assert(!document.querySelector(".metrics") && !document.querySelector(".charts") && text().includes("正在加载当前企业"), "Stale chart survived refresh");
    assert(text().includes("原问数 owner 插槽始终可见"), "Question owner hidden during loading");
    waiting.resolve(snapshot({ days: 7 })); await settle(); assert(select.value === "7", "Wrong range");
  });
  await scenario("ready zero opens empty records; missing callback stays disabled", async () => {
    const value = snapshot(); value.metrics = value.metrics.map(row => ({ ...row, status: "ready", value: 0 }));
    mount("zero", apiFor({ overview: async () => value, details: async query => details(query, value, { items: [], total: 0 }) })); await settle();
    assert(!metric("营销任务").disabled && text().includes("四类记录均为 0"), "Zero is unavailable or fake donut");
    metric("营销任务").click(); await settle(); assert(text().includes("此范围内暂无可见记录") && button("下一页").disabled, "Empty page wrong");
    mount("no-open", apiFor(), { onOpenRecord: undefined }); await settle(); metric("营销任务").click(); await settle();
    assert(button("打开记录").disabled, "Missing open callback enabled");
  });
  await scenario("current denial closes modal and purges all private metric/chart/detail data", async () => {
    mount("denial", apiFor({ details: async () => { throw { status: 403 }; } })); await settle(); metric("营销任务").click(); await settle();
    assert(text().includes("授权已失效") && !document.querySelector("dialog") && !document.querySelector(".metrics") && !document.querySelector(".charts"), "Denial leaked prior data");
    assert(button("刷新概览").disabled && document.querySelector("select").disabled, "Denied requests remain enabled");
  });
  await scenario("new identity or enterprise discards old pending data", async () => {
    const waiting = deferred(); mount("identity-old", apiFor({ details: () => waiting.promise })); await settle(); metric("营销任务").click(); await settle();
    mount("identity-new", apiFor(), { enterprise: { id: "enterprise-B", name: "合成企业B", synthetic: true } });
    assert(!document.querySelector(".metrics") && !document.querySelector("dialog"), "Previous identity survives mount"); await settle();
    waiting.reject({ status: 401 }); await settle(); assert(document.querySelector(".metrics") && !text().includes("登录已失效"), "Late old denial reached new identity");
  });
  await scenario("failed overview offers explicit retry with no invented totals", async () => {
    const api = apiFor({ overview: async () => { throw { status: 503 }; } }); mount("failed", api); await settle();
    assert(text().includes("加载失败") && !document.querySelector(".charts"), "Failure faked chart");
    api.overview = async () => snapshot(); button("刷新概览").click(); await settle(); assert(document.querySelector(".charts"), "Retry failed");
  });
  const layoutSnapshot = snapshot(); layoutSnapshot.metrics = layoutSnapshot.metrics.map((row, index) => ({ ...row, status: "ready", value: [30, 24, 37, 6, 25, 37, 4, 3][index] }));
  mount("layout", apiFor({ overview: async () => layoutSnapshot,
    details: async query => details(query, layoutSnapshot, { items: [record({ title: "超长记录".repeat(45), id: "long-record-" + "a".repeat(170) })] }) }),
  { enterprise: { id: "enterprise-A", name: "超长授权企业名称".repeat(12), synthetic: true } }); await settle();
  window.__analysisResults = results;
  window.__analysisLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, columns: getComputedStyle(document.querySelector(".metrics")).gridTemplateColumns.split(" ").length,
    h1: document.querySelectorAll("h1").length, overflow: [...document.querySelectorAll(".cockpit > :not(dialog)")].filter(item => item.getBoundingClientRect().right > innerWidth + 1 || item.getBoundingClientRect().left < -1).map(item => item.className) });
  document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__analysisResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
