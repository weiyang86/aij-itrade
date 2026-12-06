// Synthetic ReactDOM interaction fixture using the ORIGINAL V2 fixtures/controller.
// This starts no backend or login session and is never HTTP or business acceptance evidence.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AnalysisCockpit } from "./cockpit.tsx";
import { detail as reportDetail, empty as emptyReport, apiDouble as reportApi, word as reportWord } from "../analysis-reports/test-fixtures.mjs";
import { deferred, details, record, snapshot } from "../business-overview-extension/test-fixtures.mjs";

const root = createRoot(document.getElementById("root")), results = [], calls = [], opened = [], downloaded = [], decisionCalls = [];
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
  await scenario("StrictMode starts original controller, eight honest metrics and folded original question owner", async () => {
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
    assert(document.querySelector(".questions") && !document.querySelector(".questions").open, "Original questions must stay folded during loading");
    waiting.resolve(snapshot({ days: 7 })); await settle(); assert(select.value === "7", "Wrong range");
  });
  await scenario("ready zero opens empty records; missing callback stays disabled", async () => {
    const value = snapshot(); value.metrics = value.metrics.map(row => ({ ...row, status: "ready", value: 0 }));
    mount("zero", apiFor({ overview: async () => value, details: async query => details(query, value, { items: [], total: 0 }) })); await settle();
    assert(!metric("营销任务").disabled && text().includes("八项记录均为 0"), "Zero is unavailable or fake donut");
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
    api.overview = async () => snapshot(); button("刷新概览").click(); await settle(); assert(document.querySelector(".metrics"), "Retry failed");
  });
  const permissions = { operate: true, export: true, execute: true, readRun: true };
  function decisionApi(overrides = {}) {
    const base = reportApi(overrides);
    return Object.fromEntries(Object.entries(base).map(([name, fn]) => [name, (...args) => { decisionCalls.push([name, ...args]); return fn(...args); }]));
  }
  const reportProps = api => ({ decisions: api, decisionPermissions: permissions, onDecisionDownload: file => downloaded.push(file) });
  await scenario("report startup and history never generate; one explicit action yields eight findings and bound recommendations", async () => {
    decisionCalls.length = 0; downloaded.length = 0;
    mount("report-start", apiFor(), reportProps(decisionApi())); await settle();
    assert(!decisionCalls.some(c => c[0] === "create") && text().includes("未生成前不展示 AI 内容"), "Browsing called generation");
    button("生成分析报告").click(); button("生成分析报告")?.click(); await settle();
    assert(decisionCalls.filter(c => c[0] === "create").length === 1, "Duplicate create");
    assert(document.querySelectorAll(".findings li").length === 8 && document.querySelectorAll(".recommendations li").length === 3, "Missing exact findings/actions");
    assert(text().includes("事实依据：线索记录数 · 8 条") && text().includes("合成测试报告"), "Evidence or simulation label lost");
    assert(!document.querySelector(".questions").open, "Legacy questions dominate initial reading");
  });
  await scenario("historical period mismatch and Word callback stay bound to selected saved report", async () => {
    downloaded.length = 0; decisionCalls.length = 0;
    [...document.querySelectorAll(".history li button")].find(b => b.textContent.includes("7 天")).click(); await settle();
    assert(text().includes("当前生成周期与下方当前统计为 30 天") && text().includes("保存周期：最近 7 天"), "Periods silently mixed");
    button("下载 Word 报告").click(); await settle();
    assert(downloaded.length === 1 && downloaded[0].originalName === "analysis-decision-decision-7.docx", "Wrong selected report file");
    assert(decisionCalls.find(c => c[0] === "word")[2] === "decision-7" && !decisionCalls.some(c => c[0] === "create"), "Download generated or used current period");
  });
  await scenario("period changes fence an uncertain generation and restore the same original request key", async () => {
    const waiting = deferred(); decisionCalls.length = 0;
    mount("report-range", apiFor(), reportProps(decisionApi({ create: () => waiting.promise }))); await settle();
    button("生成分析报告").click(); await settle(); const original = decisionCalls.find(c => c[0] === "create")[1];
    const select = document.querySelector("select"); select.value = "7"; select.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    waiting.resolve(reportDetail()); await settle();
    assert(!document.querySelector(".paper") && !text().includes("报告摘要"), "Late old-period report appeared");
    select.value = "30"; select.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    button("恢复原请求").click(); await settle();
    const requests = decisionCalls.filter(c => c[0] === "create");
    assert(requests.length === 2 && requests[1][1].requestKey === original.requestKey, "Period switch lost idempotency binding");
  });
  await scenario("empty, queued and failed reports give honest original-request actions", async () => {
    for (const status of ["empty", "queued", "failed"]) {
      const d = status === "empty" ? emptyReport() : reportDetail();
      if (status !== "empty") { d.question.status = status; d.answer = null; }
      decisionCalls.length = 0;
      mount("report-" + status, apiFor(), reportProps(decisionApi({ create: async () => d, refresh: async () => d }))); await settle();
      button("生成分析报告").click(); await settle();
      assert(!document.querySelector(".recommendations"), "Non-success fabricated AI actions");
      if (status === "empty") assert(text().includes("未调用 AI") && !button("下载 Word 报告").disabled, "Empty report is dishonest or undownloadable");
      else assert(button("下载 Word 报告").disabled && !button("同步原报告").disabled, "Pending/failed report lacks recovery gate");
      button("同步原报告").click(); await settle();
      assert(decisionCalls.filter(c => c[0] === "create").length === 1, "Sync created a second report");
    }
  });
  await scenario("late Word bytes cannot leave after range changes", async () => {
    const waiting = deferred(); downloaded.length = 0;
    mount("report-late-file", apiFor(), reportProps(decisionApi({ word: () => waiting.promise }))); await settle();
    button("生成分析报告").click(); await settle(); button("下载 Word 报告").click(); await settle();
    const select = document.querySelector("select"); select.value = "7"; select.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    waiting.resolve(reportWord()); await settle(); assert(downloaded.length === 0, "Stale file escaped range fence");
  });
  await scenario("report source denial clears report, current facts, history and old questions", async () => {
    downloaded.length = 0;
    mount("report-denial", apiFor(), reportProps(decisionApi({ word: async () => { throw { status: 403 }; } }))); await settle();
    button("生成分析报告").click(); await settle(); button("下载 Word 报告").click(); await settle();
    assert(text().includes("授权已失效") && !document.querySelector(".paper") && !document.querySelector(".metrics") && !document.querySelector(".history") && !document.querySelector(".questions"), "Denial did not purge page");
    assert(document.querySelector("select").disabled && downloaded.length === 0, "Denied side effects remain");
  });
  const layoutSnapshot = snapshot(); layoutSnapshot.metrics = layoutSnapshot.metrics.map((row, index) => ({ ...row, status: "ready", value: [30, 24, 37, 6, 25, 37, 4, 3][index] }));
  mount("layout", apiFor({ overview: async () => layoutSnapshot,
    details: async query => details(query, layoutSnapshot, { items: [record({ title: "超长记录".repeat(45), id: "long-record-" + "a".repeat(170) })] }) }),
  { ...reportProps(decisionApi()), enterprise: { id: "enterprise-A", name: "超长授权企业名称".repeat(12), synthetic: true } }); await settle();
  [...document.querySelectorAll(".history li button")].find(b => b.textContent.includes("30 天")).click(); await settle();
  window.__analysisResults = results;
  window.__analysisLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, columns: getComputedStyle(document.querySelector(".metrics")).gridTemplateColumns.split(" ").length,
    h1: document.querySelectorAll("h1").length, reportOverflow: [...document.querySelectorAll(".reports *")].filter(item => item.getBoundingClientRect().width && (item.getBoundingClientRect().right > innerWidth + 1 || item.getBoundingClientRect().left < -1)).map(item => item.className), overflow: [...document.querySelectorAll(".cockpit > :not(dialog)")].filter(item => item.getBoundingClientRect().right > innerWidth + 1 || item.getBoundingClientRect().left < -1).map(item => item.className) });
  document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__analysisResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
