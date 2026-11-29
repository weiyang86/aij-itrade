// Synthetic ReactDOM targets. No route, HTTP server, database or model is started.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { BusinessQuestionsPanel } from "./panel.tsx";
import { apiDouble, deferred, detail, exported, page } from "./test-fixtures.mjs";

const root = createRoot(document.getElementById("root")), results = [], deliveries = [], calls = [];
const assert = (value, message) => { if (!value) throw new Error(message); };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() { await tick(); await tick(); await tick(); }
const text = () => document.getElementById("root").textContent;
function button(label) { const b = [...document.querySelectorAll("button")].find(b => b.textContent === label); assert(b, `Missing button ${label}`); return b; }
function question(id) { const b = [...document.querySelectorAll('[aria-label="五个固定问题"] button')].find(b => b.textContent.startsWith(id.toUpperCase())); assert(b, `Missing question ${id}`); return b; }
function propsFor(api, patch = {}) { return { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: "session-A", permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true, onExport: data => deliveries.push(data), ...patch }; }
function mount(key, api = apiDouble(), patch = {}) { flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(BusinessQuestionsPanel, propsFor(api, { sessionKey: key, ...patch }))))); }
async function scenario(name, action) { try { await action(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, message: error.message }); } }
const click = async label => { button(label).click(); await settle(); };

document.addEventListener("keydown", event => {
  if (event.key === "Enter") window.__questionKeyFocus = { label: document.activeElement.textContent, documentFocused: document.hasFocus() };
}, true);

async function run() {
  await scenario("StrictMode history loading, five native question controls and running-to-success original Run", async () => {
    calls.length = 0;
    const running = detail("q3"); running.question.status = "running"; running.answer = null;
    const api = apiDouble({ create: async input => { calls.push(["create", input]); return running; }, refresh: async (_e, id) => { calls.push(["refresh", id]); return detail("q3"); } });
    mount("run", api); await settle(); assert(document.querySelectorAll('[aria-label="五个固定问题"] button').length === 5, "Five questions missing");
    question("q3").click(); await settle(); await click("发起问数");
    assert(text().includes("尚无已完成答案") && text().includes("run-A"), "Running state incorrect");
    assert(question("q2").disabled, "Bound selection changed implicitly");
    await click("同步原 Run"); assert(text().includes("保存时的事实数量") && text().includes("待人工核实的模型叙述"), "Saved answer missing");
    assert(calls.length === 2 && calls[0][1].questionId === "q3" && calls[1][1] === "question-A", "Wrong original Run request");
  });
  await scenario("history native pagination and detail selection", async () => {
    calls.length = 0; mount("history", apiDouble({ list: async (_e, p) => { calls.push(["page", p]); return page(p, { total: 21 }); }, detail: async (_e, id) => { calls.push(["detail", id]); return detail(); } })); await settle();
    await click("下一页"); assert(text().includes("第 2 页 / 2 页") && button("下一页").disabled, "History total not respected");
    document.querySelector('[aria-label="本人的问数历史"] li button').click(); await settle(); assert(text().includes("Run：run-A"), "History detail missing");
    assert(calls.at(-1)[0] === "detail", "Wrong history action");
  });
  await scenario("uncertain create and 409 retain original key until explicit new-question action", async () => {
    const requests = []; let n = 0;
    mount("keys", apiDouble({ create: async input => { requests.push(input); if (++n <= 2) throw { status: n === 1 ? 503 : 409 }; return detail(input.questionId); } })); await settle();
    question("q2").click(); await settle(); await click("发起问数"); await click("重试原请求（沿用请求键）");
    assert(text().includes("绑定冲突") && question("q2").getAttribute("aria-pressed") === "true", "Conflict lost input");
    await click("重试原请求（沿用请求键）"); assert(new Set(requests.map(r => r.requestKey)).size === 1, "Automatic new key");
    await click("另建一次问数"); question("q4").click(); await settle(); await click("发起问数");
    assert(requests.at(-1).questionId === "q4" && requests.at(-1).requestKey !== requests[0].requestKey, "Explicit new request missing");
  });
  await scenario("real-empty contract displays no model answer and readonly can browse history", async () => {
    const empty = detail(); empty.question.status = "empty"; empty.question.runId = null; empty.answer = null;
    empty.snapshot.metrics.forEach(m => { m.value = 0; }); empty.snapshot.sources = []; empty.snapshot.sourceRecordIds = [];
    mount("empty", apiDouble({ create: async () => empty })); await settle(); await click("发起问数"); assert(text().includes("未调用模型") && !document.querySelector('[aria-label="待人工核实的模型叙述"]'), "Empty pretends model success");
    mount("readonly", apiDouble(), { executeAllowed: false }); await settle(); assert(text().includes("只读模式") && button("发起问数").disabled, "Readonly execute enabled");
    document.querySelector('[aria-label="本人的问数历史"] li button').click(); await settle(); assert(text().includes("Run：run-A") && button("同步原 Run").disabled, "Readonly browse denied or refresh enabled");
  });
  await scenario("enterprise switch clears private detail synchronously and drops delayed export", async () => {
    const wait = deferred(); deliveries.length = 0;
    mount("enterprise", apiDouble({ exportVersion: () => wait.promise })); await settle(); await click("发起问数"); button("导出 JSON").click(); await settle();
    mount("enterprise", apiDouble({ list: async () => page(1, { items: [], total: 0 }) }), { enterprise: { id: "enterprise-B", name: "合成企业B", synthetic: true } });
    assert(!text().includes("Run：run-A") && !text().includes("合成企业A"), "Old enterprise visible in commit");
    wait.resolve(exported()); await settle(); assert(deliveries.length === 0 && !text().includes("JSON 已交"), "Late old export delivered");
  });
  await scenario("identity switch drops delayed old denial and permission narrowing clears detail", async () => {
    const wait = deferred(); mount("old-identity", apiDouble({ create: () => wait.promise })); await settle(); button("发起问数").click(); await settle();
    mount("new-identity"); assert(!text().includes("Run："), "Private detail in identity commit"); await settle(); wait.reject({ status: 401 }); await settle();
    assert(!text().includes("登录已失效"), "Old denial invalidates new identity");
    await click("发起问数"); mount("new-identity", apiDouble(), { permissions: { view: true, operate: true, export: false } });
    assert(!text().includes("Run：run-A") && button("导出 JSON").disabled, "Permission narrowing kept prior detail");
  });
  await scenario("current source denial purges history, detail and bound input", async () => {
    mount("denied", apiDouble({ refresh: async () => { throw { status: 403 }; } })); await settle(); await click("发起问数"); await click("同步原 Run");
    assert(text().includes("授权已失效") && !text().includes("Run：run-A") && !document.querySelector('[aria-label="本人的问数历史"] li'), "Denied data retained");
    assert(button("发起问数").disabled && button("刷新历史").disabled, "Denied requests remain active");
  });
  await scenario("UI_RESPONSE_STALE is cancellation and keeps same request key", async () => {
    const requests = []; let n = 0;
    mount("cancelled", apiDouble({ create: async input => { requests.push(input); if (++n === 1) throw { code: "UI_RESPONSE_STALE", status: 401 }; return detail(); } })); await settle();
    await click("发起问数"); assert(text().includes("请求已取消") && !text().includes("登录已失效"), "Cancellation masquerades as denial");
    await click("重试原请求（沿用请求键）"); assert(requests[0].requestKey === requests[1].requestKey, "Cancellation generated a key");
  });
  await scenario("controlled export, missing sink and escaped source/model text", async () => {
    const d = detail(); d.answer.summary = "<script>unsafe()</script>"; d.snapshot.sources[0].title = "<img src=x onerror=unsafe()>";
    const payload = exported(d); deliveries.length = 0;
    mount("export", apiDouble({ create: async () => d, exportVersion: async () => payload })); await settle(); await click("发起问数"); await click("导出 JSON");
    assert(deliveries.length === 1 && deliveries[0] === payload, "Export cloned or bypassed sink");
    assert(!document.querySelector('[aria-label="待人工核实的模型叙述"] script') && !document.querySelector('[aria-label="统计来源"] img'), "Unsafe HTML rendered");
    assert(document.querySelector('[aria-label="统计来源"] a').getAttribute("href").startsWith("/ai-itrade/"), "Unknown source target");
    mount("missing-sink", apiDouble(), { onExport: undefined }); await settle(); await click("发起问数"); assert(button("导出 JSON").disabled, "Missing sink still exports");
  });
  const long = detail(); long.snapshot.sources[0].title = "超长来源".repeat(35); long.answer.summary = "人工核实建议".repeat(70);
  const layoutApi = apiDouble({ create: async () => long, list: async () => { calls.push(["keyboard-list"]); return page(); } });
  mount("layout", layoutApi, { enterprise: { id: "enterprise-A", name: "超长授权企业名称".repeat(20), synthetic: true } }); await settle(); await click("发起问数");
  window.__questionKeyboardCount = () => calls.filter(c => c[0] === "keyboard-list").length;
  window.__questionLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll('[aria-label="五个预设业务问数"] *')].filter(e => e.getBoundingClientRect().width > 0 && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map(e => e.tagName),
    questions: document.querySelectorAll('[aria-label="五个固定问题"] button').length });
  window.__questionResults = results; document.body.dataset.testStatus = "done";
}
void run().catch(error => { window.__questionResults = [{ name: "fixture crash", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
