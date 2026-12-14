import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { apiDouble, deferred, detail, exported, page } from "./test-fixtures.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true, compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessQuestionsPanel, BusinessQuestionsView } = require("./panel.tsx");
const { createBusinessQuestionsController } = require("./state.ts");
const { createBusinessQuestionsApi } = require("./api.ts");
const { validateQuestion, validatePage, questionFailure, validRequestKey } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

function fixture(overrides = {}, patch = {}) {
  const calls = [], deliveries = [];
  const api = apiDouble({ create: async input => { calls.push(input); return detail(input.questionId); }, ...overrides });
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: "session-A", permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true, onExport: data => deliveries.push(data), ...patch };
  let key = 0;
  const controller = createBusinessQuestionsController({ ...props, enterpriseId: props.enterprise.id, synthetic: true, requestKey: () => `request-key-${String(++key).padStart(20, "0")}` });
  return { api, props, controller, calls, deliveries };
}
const html = f => renderToStaticMarkup(React.createElement(BusinessQuestionsView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }));
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (predicate(node)) result.push(node); nodes(node.props?.children, predicate, result); return result;
}
const text = node => node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
const buttons = f => nodes(renderWithHooks(BusinessQuestionsView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }), n => n.type === "button");
const click = async (f, label) => { const b = buttons(f).find(b => text(b) === label); assert.ok(b, label); assert.equal(b.props.disabled, false, label); b.props.onClick(); await new Promise(resolve => setImmediate(resolve)); };

test("SDK adapter sends only frozen inputs, encoded routes and original abort signal", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createBusinessQuestionsApi(async (...args) => { calls.push(args); return {}; }, fence), signal = new AbortController().signal;
  await api.create({ enterpriseId: "enterprise A", questionId: "q2", requestKey: "original-key-123456", days: 90, prompt: "ignored" }, signal);
  await api.list("enterprise A", 2, 20, signal); await api.detail("enterprise A", "id /?", signal); await api.refresh("enterprise A", "id /?", signal);
  assert.deepEqual(JSON.parse(calls[0][1].body), { enterpriseId: "enterprise A", questionId: "q2", requestKey: "original-key-123456" });
  assert.equal(calls[1][0], "/client/plugins/ai-itrade/business-questions?enterpriseId=enterprise+A&page=2&pageSize=20");
  assert.equal(calls[2][0], "/client/plugins/ai-itrade/business-questions/id%20%2F%3F?enterpriseId=enterprise+A");
  assert.equal(calls[3][0].endsWith("/id%20%2F%3F/refresh"), true); assert.deepEqual(JSON.parse(calls[3][1].body), { enterpriseId: "enterprise A" });
  calls.forEach(([, init]) => assert.equal(init.signal, signal));
});

test("raw JSON export uses bounded ORIGINAL SDK binary branch and preserves parsed fence receipt", async () => {
  const fence = new SideEffectFence(); fence.activate(); let init, path;
  const bytes = new TextEncoder().encode(JSON.stringify(exported()));
  const api = createBusinessQuestionsApi(async (p, i) => { path = p; init = i; return { bytes, headers: new Headers({ "content-type": "application/json; charset=utf-8" }) }; }, fence);
  const value = await api.exportVersion("enterprise A", "id/?");
  assert.equal(path, "/client/plugins/ai-itrade/business-questions/id%2F%3F/export?enterpriseId=enterprise+A");
  assert.equal(init.responseKind, "binary"); assert.equal(init.maxResponseBytes, 512 * 1024); assert.equal(bytes.every(b => b === 0), true);
  let delivered; fence.deliver(value, data => { delivered = data; }); assert.equal(delivered, value); assert.throws(() => fence.deliver(value, () => {}));
});

test("malformed JSON, non-JSON content and stale export are rejected without sink", async () => {
  for (const [body, contentType] of [["bad-json", "application/json"], ["[]", "application/json"], ["{}", "text/html"]]) {
    const fence = new SideEffectFence(); fence.activate();
    const api = createBusinessQuestionsApi(async () => ({ bytes: new TextEncoder().encode(body), headers: new Headers({ "content-type": contentType }) }), fence);
    await assert.rejects(api.exportVersion("enterprise-A", "question-A"));
  }
  const wait = deferred(), fence = new SideEffectFence(); fence.activate();
  const api = createBusinessQuestionsApi(() => wait.promise, fence); const pending = api.exportVersion("enterprise-A", "question-A");
  fence.invalidate(); fence.activate(); wait.resolve({ bytes: new TextEncoder().encode(JSON.stringify(exported())), headers: new Headers({ "content-type": "application/json" }) });
  await assert.rejects(pending, e => e.code === "UI_RESPONSE_STALE");
});

test("current 401/403 invalidates fence and host once; stale denial never invalidates newer identity", async () => {
  for (const status of [401, 403]) {
    const fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createBusinessQuestionsApi(async () => { throw { status }; }, fence, () => denied++);
    await assert.rejects(api.list("enterprise-A", 1, 20), e => e.status === status); assert.equal(denied, 1); assert.throws(() => fence.begin());
    fence.activate(); const waiting = deferred(), old = createBusinessQuestionsApi(() => waiting.promise, fence, () => denied++).detail("enterprise-A", "question-A");
    fence.invalidate(); fence.activate(); waiting.reject({ status }); await assert.rejects(old, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 1); assert.doesNotThrow(() => fence.begin());
  }
});

test("all five actual selection/submit handlers send ID only and render server facts", async () => {
  for (const id of ["q1", "q2", "q3", "q4", "q5"]) {
    const f = fixture(); await f.controller.start();
    const select = buttons(f).find(b => text(b).startsWith(id.toUpperCase())); select.props.onClick(); await click(f, "发起问数");
    assert.equal(f.calls[0].questionId, id); assert.deepEqual(Object.keys(f.calls[0]).sort(), ["enterpriseId", "questionId", "requestKey"]);
    assert.equal(f.controller.getSnapshot().detail.question.days, id === "q1" ? 7 : id === "q5" ? 90 : 30);
    assert.match(html(f), /保存时的事实数量/); assert.match(html(f), /本人及明确分派/); assert.match(html(f), /Run：run-A/);
  }
});

test("uncertain failure/409 retains selection and key; duplicate pending ignored; new key requires explicit action", async () => {
  const calls = [], waiting = deferred(); let n = 0;
  const f = fixture({ create: input => { calls.push(input); n++; return n === 1 ? waiting.promise : n === 2 ? Promise.reject({ status: 409 }) : Promise.resolve(detail(input.questionId)); } });
  f.controller.select("q3"); const first = f.controller.submit(); await f.controller.submit(); assert.equal(calls.length, 1);
  waiting.reject({ status: 503 }); await first; const binding = f.controller.getSnapshot().binding;
  f.controller.select("q4"); assert.equal(f.controller.getSnapshot().selected, "q3");
  await f.controller.submit(); assert.match(f.controller.getSnapshot().error, /冲突/); assert.equal(f.controller.getSnapshot().binding, binding);
  await f.controller.submit(); assert.equal(new Set(calls.map(c => c.requestKey)).size, 1);
  await click(f, "另建一次问数"); f.controller.select("q4"); await f.controller.submit(); assert.notEqual(calls[3].requestKey, calls[0].requestKey);
});

test("invalid request factory and foreign runtime question input cannot call API", async () => {
  assert.equal(validRequestKey("short"), false); assert.equal(validRequestKey("含中文".repeat(10)), false);
  for (const key of ["short", "x".repeat(129), "with space".repeat(3), "\n".repeat(16)]) {
    let called = 0; const c = createBusinessQuestionsController({ api: apiDouble({ create: async () => { called++; return detail(); } }), enterpriseId: "enterprise-A", permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true, requestKey: () => key });
    c.select("q100"); assert.equal(c.getSnapshot().selected, "q1"); await c.submit(); assert.equal(called, 0); assert.ok(c.getSnapshot().error);
  }
});

test("history actual pagination and detail handlers retain server total; refresh reuses original record", async () => {
  const calls = [], f = fixture({ list: async (_e, p) => { calls.push(["list", p]); return page(p, { total: 21 }); }, detail: async (_e, id) => { calls.push(["detail", id]); return detail(); }, refresh: async (_e, id) => { calls.push(["refresh", id]); return detail(); } });
  await f.controller.start(); await click(f, "下一页");
  assert.deepEqual(calls.slice(0, 2), [["list", 1], ["list", 2]]); assert.match(html(f), /共 21 条/);
  const history = buttons(f).find(b => text(b).startsWith("近七天")); history.props.onClick(); await new Promise(resolve => setImmediate(resolve));
  await click(f, "同步原 Run"); assert.deepEqual(calls.slice(2), [["detail", "question-A"], ["refresh", "question-A"]]); assert.equal(f.calls.length, 0);
});

test("queued/running/failed/empty render honest states and retain original Run/Trace", async () => {
  for (const status of ["queued", "running", "failed", "empty"]) {
    const d = detail(); d.question.status = status; d.answer = null;
    if (status === "empty") { d.question.runId = null; d.snapshot.metrics.forEach(m => { m.value = 0; }); d.snapshot.sources = []; d.snapshot.sourceRecordIds = []; }
    if (status === "failed") d.question.errorCode = "QUESTION_ANSWER_PARSE_ERROR";
    const f = fixture({ create: async () => d }); await f.controller.submit(); assert.equal(f.controller.getSnapshot().detail.question.status, status);
    if (status === "empty") assert.match(html(f), /未调用模型/); else assert.match(html(f), /run-A/);
    if (status === "failed") assert.match(html(f), /QUESTION_ANSWER_PARSE_ERROR/);
  }
});

test("strict result validation rejects ownership, coverage, counts, unavailable and unsafe source defects", () => {
  const mutations = [d => { d.question.enterpriseId = "enterprise-B"; }, d => { d.snapshot.enterpriseId = "enterprise-B"; }, d => { d.question.questionId = "q2"; }, d => { d.snapshot.metrics[0].status = "unavailable"; }, d => { d.snapshot.metrics[0].value = -1; }, d => { d.answer.observations[0].value++; }, d => { d.answer.observations.pop(); }, d => { d.answer.observations[1].metricId = d.answer.observations[0].metricId; }, d => { d.answer.summary = "有12条"; }, d => { d.answer.summary = "有１２条"; }, d => { d.answer.extra = "forbidden"; }, d => { d.answer.summary = "长".repeat(601); }, d => { d.answer.nextChecks = Array(4).fill(d.answer.nextChecks[0]); }, d => { d.snapshot.sources[0].href = "javascript:alert(1)"; }, d => { d.snapshot.sources[0].href = "/admin"; }, d => { d.snapshot.sources[0].title = "长".repeat(161); }, d => { d.snapshot.sources[0].recordId = "untracked"; }, d => { d.snapshot.sourceRecordIds = Array(501).fill("record-A"); }, d => { d.snapshot.synthetic = false; }, d => { d.snapshot.metrics[0].value = null; }, d => { d.question.status = "failed"; }];
  for (const mutate of mutations) { const d = detail(); mutate(d); assert.throws(() => validateQuestion(d, "enterprise-A", true), String(mutate)); }
  assert.throws(() => validatePage(page(2), "enterprise-A", 1));
});

test("original bound record, selected history question and existing Run cannot be substituted", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.submit();
  const changedRecord = detail(); changedRecord.question.id = "other-record";
  f.controller.setApi(apiDouble({ create: async () => changedRecord })); await f.controller.submit();
  assert.equal(f.controller.getSnapshot().detail.question.id, "question-A"); assert.ok(f.controller.getSnapshot().error);
  const changedRun = detail(); changedRun.question.runId = "different-run";
  f.controller.setApi(apiDouble({ refresh: async () => changedRun })); await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().detail.question.runId, "run-A"); assert.ok(f.controller.getSnapshot().error);
  f.controller.setApi(apiDouble({ detail: async () => detail("q2") })); await f.controller.open("question-A");
  assert.equal(f.controller.getSnapshot().detail, null); assert.ok(f.controller.getSnapshot().error);
});

test("host denial callback failure cannot replace real denial or prevent panel purge", async () => {
  const fence = new SideEffectFence(); fence.activate();
  const api = createBusinessQuestionsApi(async () => { throw { status: 403 }; }, fence, () => { throw new Error("host cleanup failed"); });
  const f = fixture(); await f.controller.submit(); f.controller.setApi(api); await f.controller.refresh();
  assert.equal(f.controller.getSnapshot().denied, true); assert.equal(f.controller.getSnapshot().detail, null); assert.throws(() => fence.begin());
});

test("401/403 during every operation clears all data and blocks further requests", async () => {
  for (const method of ["create", "list", "detail", "refresh", "exportVersion"]) for (const status of [401, 403]) {
    const f = fixture(); await f.controller.start(); await f.controller.submit();
    f.controller.setApi(apiDouble({ [method]: async () => { throw { status }; } }));
    if (method === "list") await f.controller.page(); else if (method === "detail") await f.controller.open("question-A"); else await f.controller[method === "create" ? "submit" : method]();
    const s = f.controller.getSnapshot(); assert.equal(s.denied, true, method); assert.equal(s.detail, null); assert.equal(s.history, null); assert.equal(s.binding, null); assert.equal(s.pending, null);
    await f.controller.submit(); assert.equal(f.calls.length, 1); assert.equal(f.deliveries.length, 0);
  }
});

test("stale UI response is cancellation, retains original key and never claims authorization denial", async () => {
  const f = fixture({ create: async () => { throw { code: "UI_RESPONSE_STALE", status: 401 }; } }); await f.controller.submit();
  assert.equal(f.controller.getSnapshot().denied, false); assert.equal(f.controller.getSnapshot().error, null); assert.ok(f.controller.getSnapshot().binding); assert.match(f.controller.getSnapshot().notice, /已取消/);
  assert.equal(questionFailure({ name: "AbortError", status: 403 }).denied, false);
});

test("dispose rejects delayed create/detail/list/refresh/export successes and denials; StrictMode restart works", async () => {
  for (const method of ["create", "list", "detail", "refresh", "exportVersion"]) for (const denial of [false, true]) {
    const waiting = deferred(), f = fixture(); await f.controller.start(); await f.controller.submit();
    f.controller.setApi(apiDouble({ [method]: () => waiting.promise }));
    const pending = method === "list" ? f.controller.page() : method === "detail" ? f.controller.open("question-A") : f.controller[method === "create" ? "submit" : method]();
    f.controller.dispose(); f.controller.setApi(apiDouble()); await f.controller.start();
    if (denial) waiting.reject({ status: 401 }); else waiting.resolve(method === "list" ? page() : method === "exportVersion" ? exported() : detail());
    await pending; assert.equal(f.controller.getSnapshot().detail, null, method); assert.equal(f.controller.getSnapshot().denied, false); assert.equal(f.deliveries.length, 0); assert.ok(f.controller.getSnapshot().history);
  }
});

test("export sink receives exact receipt object; invalid/mismatched and refused delivery cannot claim success", async () => {
  const data = exported(), f = fixture({ exportVersion: async () => data }); await f.controller.submit(); await click(f, "导出 JSON"); assert.equal(f.deliveries[0], data);
  for (const patch of [{ format: "wrong" }, { exportedAt: "bad" }, { question: { ...data.question, id: "other" } }, { snapshot: { ...data.snapshot, enterpriseId: "other" } }]) {
    const bad = fixture({ exportVersion: async () => ({ ...data, ...patch }) }); await bad.controller.submit(); await bad.controller.exportVersion(); assert.equal(bad.deliveries.length, 0); assert.ok(bad.controller.getSnapshot().error);
  }
  const refused = fixture({}, { onExport: () => { throw { code: "UI_RESPONSE_STALE" }; } }); await refused.controller.submit(); await refused.controller.exportVersion(); assert.equal(refused.controller.getSnapshot().error, null); assert.match(refused.controller.getSnapshot().notice, /取消/);
});

test("readonly and missing execute/read/export/sink permissions enforce controller AND controls", async () => {
  for (const patch of [{ permissions: { view: true, operate: false, export: true } }, { executeAllowed: false }, { readRunAllowed: false }]) {
    const f = fixture({}, patch); await f.controller.start(); await f.controller.submit(); assert.equal(f.calls.length, 0); assert.ok(f.controller.getSnapshot().history); assert.match(html(f), /只读/);
    assert.equal(buttons(f).find(b => text(b) === "发起问数").props.disabled, true);
  }
  for (const patch of [{ permissions: { view: true, operate: true, export: false } }, { onExport: undefined }]) {
    const f = fixture({}, patch); await f.controller.submit(); await f.controller.exportVersion(); assert.equal(f.deliveries.length, 0); assert.equal(buttons(f).find(b => text(b) === "导出 JSON").props.disabled, true);
  }
});

test("identity, enterprise, synthetic and permission changes are synchronous remount boundaries", () => {
  const f = fixture(), key = renderWithHooks(BusinessQuestionsPanel, f.props).key;
  for (const patch of [{ sessionKey: "session-B" }, { enterprise: { ...f.props.enterprise, id: "enterprise-B" } }, { enterprise: { ...f.props.enterprise, synthetic: false } }, { executeAllowed: false }, { readRunAllowed: false }, { permissions: { ...f.props.permissions, export: false } }, { onExport: undefined }]) assert.notEqual(key, renderWithHooks(BusinessQuestionsPanel, { ...f.props, ...patch }).key);
  assert.match(renderToStaticMarkup(React.createElement(BusinessQuestionsPanel, { ...f.props, sessionKey: "" })), /核验登录/);
});

test("server HTML remains escaped text and local source target remains validated", async () => {
  const d = detail(); d.snapshot.sources[0].title = "<img src=x onerror=alert()>"; d.answer.summary = "<script>unsafe()</script>";
  const f = fixture({ create: async () => d }); await f.controller.submit(); const markup = html(f);
  assert.match(markup, /&lt;script&gt;/); assert.equal(markup.includes("<script>"), false); assert.match(markup, /&lt;img/); assert.match(markup, /08:00:00/); assert.doesNotMatch(markup, /合成测试数据/);
});
