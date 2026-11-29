// Synthetic ReactDOM interaction fixture. No backend, service, session or route is started.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { BusinessOverviewV2 as BusinessOverview } from "./business-overview-v2.tsx";
import { deferred, details, record, snapshot, extensionRecord } from "./test-fixtures.mjs";

const root = createRoot(document.getElementById("root")), results = [];
document.addEventListener("keydown", event => {
  if (event.key === "Enter") window.__overviewKeyFocus = { label: document.activeElement.textContent,
    outline: getComputedStyle(document.activeElement).outlineStyle, focused: document.activeElement.matches(":focus"), documentFocused: document.hasFocus() };
}, true);
const assert = (value, message) => { if (!value) throw new Error(message); };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() { await tick(); await tick(); await tick(); }
const text = () => document.getElementById("root").textContent;
const opened = [], calls = [];
function apiFor(enterpriseId = "enterprise-A", overrides = {}) {
  return {
    overview: async q => { calls.push(["overview", q]); return snapshot({ enterpriseId, days: q.days }); },
    details: async q => { calls.push(["details", q]); return details(q, snapshot({ enterpriseId, days: q.days, asOf: q.asOf })); },
    ...overrides,
  };
}
function mount(sessionKey, api, enterpriseId = "enterprise-A", onOpenRecord = r => opened.push(r), name = "合成企业A") {
  flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(BusinessOverview, {
    sessionKey, api, enterprise: { id: enterpriseId, name, synthetic: true }, onOpenRecord,
  }))));
}
function button(label) { const b = [...document.querySelectorAll("button")].find(b => b.textContent === label || b.getAttribute("aria-label") === label); assert(b, `Missing button ${label}`); return b; }
const metric = label => [...document.querySelectorAll("button")].find(b => b.getAttribute("aria-label")?.startsWith(`${label}：`));
async function scenario(name, action) {
  try { await action(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, message: error.message }); }
}

async function run() {
  await scenario("StrictMode startup, eight honest metrics and controlled record opening", async () => {
    opened.length = 0; mount("startup", apiFor()); await settle();
    assert(document.querySelectorAll(".metric").length === 8, "Eight metrics missing");
    assert(metric("活动草稿").disabled && text().includes("活动统计尚未装配"), "Unavailable metric enabled");
    metric("营销任务").click(); await settle(); button("打开记录").click();
    assert(opened.length === 1 && opened[0].recordId === "record-A", "Controlled record callback missing");
    assert(!document.querySelector('a[href]'), "Unexpected automatic navigation");
  });
  await scenario("server asOf is retained by metric clicks and pagination", async () => {
    calls.length = 0; mount("pages", apiFor()); await settle(); metric("营销任务").click(); await settle(); button("下一页").click(); await settle();
    const pages = calls.filter(c => c[0] === "details");
    assert(pages.length === 2 && pages[0][1].page === 1 && pages[1][1].page === 2, "Wrong page requests");
    assert(pages.every(c => c[1].asOf === snapshot().asOf), "asOf drifted");
    assert(text().includes("共 21 条") && button("下一页").disabled, "Server total ignored");
  });
  await scenario("window switch clears old metrics and records before delayed range resolves", async () => {
    const waiting = deferred(), api = apiFor(); mount("window", api); await settle(); metric("营销任务").click(); await settle();
    api.overview = q => { calls.push(["new-range", q]); return waiting.promise; };
    button("近 7 天").click(); await settle();
    assert(!text().includes("合成营销记录") && !document.querySelector(".metric"), "Old range remains");
    assert(text().includes("正在加载当前企业"), "Loading state missing");
    assert(calls.at(-1)[1].asOf === undefined, "New range pinned to old asOf");
    waiting.resolve(snapshot({ days: 7, asOf: "2026-11-29T01:00:00.000Z" })); await settle();
    assert(button("近 7 天").getAttribute("aria-pressed") === "true", "Wrong active window");
  });
  await scenario("ready zero drills into real empty state while null stays unavailable", async () => {
    const value = snapshot(); value.metrics[0] = { ...value.metrics[0], value: 0 };
    mount("zero", apiFor("enterprise-A", { overview: async () => value, details: async q => details(q, value, { total: 0, items: [] }) })); await settle();
    assert(metric("营销任务").getAttribute("aria-label").includes("：0，") && !metric("营销任务").disabled, "Zero treated as null");
    metric("营销任务").click(); await settle(); assert(text().includes("此范围内暂无可见记录"), "Empty state missing");
    assert(button("上一页").disabled && button("下一页").disabled, "Empty page navigation enabled");
  });
  await scenario("same-account enterprise switch clears immediately and rejects old success", async () => {
    const waiting = deferred(), api = apiFor("enterprise-A", { details: () => waiting.promise });
    mount("enterprise", api); await settle(); metric("营销任务").click(); await settle();
    mount("enterprise", apiFor("enterprise-B"), "enterprise-B", r => opened.push(r), "合成企业B");
    assert(!text().includes("合成企业A") && !document.querySelector(".metric"), "Old enterprise visible in commit");
    await settle(); waiting.resolve(details({ metricId: "marketing-tasks" }, snapshot(), { items: [record({ title: "PRIVATE-OLD-ENTERPRISE" })] })); await settle();
    assert(!text().includes("PRIVATE-OLD-ENTERPRISE"), "Late old enterprise detail leaked");
  });
  await scenario("re-login resets shown data and ignores previous identity denial", async () => {
    const waiting = deferred(); mount("identity-old", apiFor("enterprise-A", { details: () => waiting.promise })); await settle(); metric("营销任务").click(); await settle();
    mount("identity-new", apiFor()); assert(!document.querySelector(".metric"), "Previous identity metrics remain");
    await settle(); waiting.reject({ status: 401 }); await settle();
    assert(document.querySelectorAll(".metric").length === 8 && !text().includes("登录已失效"), "Late denial invalidated new identity");
  });
  await scenario("current authorization denial purges every private count and detail", async () => {
    mount("denial", apiFor("enterprise-A", { details: async () => { throw { status: 403 }; } })); await settle();
    metric("营销任务").click(); await settle();
    assert(text().includes("授权已失效") && !document.querySelector(".metric"), "Current denial retained metrics");
    assert(button("刷新概览").disabled && button("近 7 天").disabled, "Denied view can issue new requests");
  });
  await scenario("503 and expired asOf errors offer honest explicit recovery", async () => {
    const api = apiFor("enterprise-A", { overview: async () => { throw { status: 503 }; } });
    mount("errors", api); await settle(); assert(text().includes("加载失败") && !document.querySelector(".metric"), "503 lacks failure state");
    api.overview = async q => snapshot({ days: q.days }); api.details = async () => { throw { status: 400 }; };
    button("刷新概览").click(); await settle(); metric("营销任务").click(); await settle(); assert(text().includes("统计范围已失效"), "Expired range not explained");
    button("刷新概览").click(); await settle(); assert(!text().includes("统计范围已失效"), "Refresh did not clear error");
  });
  await scenario("missing open callback disables record action and server HTML stays text", async () => {
    mount("missing-open", apiFor("enterprise-A", { details: async q => details(q, snapshot(), { items: [record({ title: "<img src=x onerror=alert(1)>" })] }) }), "enterprise-A", null);
    await settle(); metric("营销任务").click(); await settle();
    assert(button("打开记录").disabled && !document.querySelector(".records img"), "Missing callback or unsafe HTML");
  });
  await scenario("publication and lead exact safe links and explicit semantic limits", async () => {
    opened.length = 0; mount("extensions", apiFor()); await settle();
    assert(text().includes("不代表当前有效链接") && text().includes("不代表唯一客户数或成交数"), "Frozen definitions missing");
    for (const [label, kind] of [["发布记录数（含已撤回）", "publication"], ["线索记录数", "lead"]]) {
      metric(label).click(); await settle(); button("打开记录").click();
      assert(opened.at(-1).kind === kind && opened.at(-1).href === extensionRecord(kind).href, "Unsafe child link");
    }
  });
  await scenario("old v1 response fails closed without substituting six-card data", async () => {
    mount("old-schema", apiFor("enterprise-A", { overview: async () => ({ ...snapshot(), schemaVersion: undefined }) })); await settle();
    assert(!document.querySelector(".metric") && text().includes("加载失败"), "Old schema accepted");
  });
  // Leave long names and details visible for real viewport and keyboard checks.
  mount("layout", apiFor("enterprise-A", { details: async q => details(q, snapshot(), { items: [record({ title: "超长记录".repeat(45) })] }) }), "enterprise-A", r => opened.push(r), "超长授权企业名称".repeat(12));
  await settle(); metric("营销任务").click(); await settle();
  window.__overviewKeyboardCount = () => calls.filter(c => c[0] === "overview").length;
  window.__overviewLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll(".workbench *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => e.tagName),
    metrics: document.querySelectorAll(".metric").length, focusStyle: getComputedStyle(button("刷新概览")).outlineStyle });
  window.__overviewResults = results; document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__overviewResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
