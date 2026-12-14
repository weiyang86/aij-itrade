import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { deferred, details, record, snapshot } from "./test-fixtures.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { BusinessOverview, BusinessOverviewView } = require("./business-overview.tsx");
const { createBusinessOverviewController } = require("./state.ts");
const { createBusinessOverviewApi } = require("./api.ts");
const { safeRecordTarget, validateOverview } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

test("actual C campaign projection opens only its exact campaign and parent pair", () => {
  const row = { id: "campaign-A", recordId: "parent-A", kind: "campaign", href: "/ai-itrade/campaigns?campaignId=campaign-A&recordId=parent-A" };
  assert.equal(safeRecordTarget(row), true);
  for (const href of [row.href.replace("campaignId=campaign-A", "campaignId=other"), row.href.replace("recordId=parent-A", "recordId=other"),
    row.href + "&redirect=https://example.invalid", row.href + "&campaignId=other", "https://example.invalid" + row.href])
    assert.equal(safeRecordTarget({ ...row, href }), false);
});

function fixture(overrides = {}) {
  const calls = [], opened = [];
  const api = { overview: async q => { calls.push(["overview", q]); return snapshot({ days: q.days }); },
    details: async q => { calls.push(["details", q]); return details(q, snapshot({ days: q.days, asOf: q.asOf })); }, ...overrides };
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: "session-A", onOpenRecord: r => opened.push(r) };
  const controller = createBusinessOverviewController({ api, enterpriseId: props.enterprise.id, synthetic: true, onOpenRecord: props.onOpenRecord });
  return { api, calls, opened, props, controller };
}
const html = f => renderToStaticMarkup(React.createElement(BusinessOverviewView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }));
function nodes(node, predicate, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => nodes(child, predicate, result)); return result; }
  if (predicate(node)) result.push(node);
  nodes(node.props?.children, predicate, result); return result;
}
const text = node => node == null || typeof node === "boolean" ? "" : typeof node !== "object" ? String(node) : Array.isArray(node) ? node.map(text).join("") : text(node.props?.children);
const buttons = f => nodes(renderWithHooks(BusinessOverviewView, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }), n => n.type === "button");

test("original SDK receives exact read-only routes, asOf, encoded scope and abort signal", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createBusinessOverviewApi(async (...args) => { calls.push(args); return {}; }, fence);
  const signal = new AbortController().signal, asOf = snapshot().asOf;
  await api.overview({ enterpriseId: "enterprise A", days: 7, signal });
  await api.overview({ enterpriseId: "enterprise A", days: 7, asOf, signal });
  await api.details({ enterpriseId: "enterprise A", days: 7, asOf, metricId: "marketing-results", page: 2, pageSize: 20, signal });
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/business-overview?enterpriseId=enterprise+A&days=7");
  assert.equal(calls[1][0].endsWith(`&asOf=${encodeURIComponent(asOf)}`), true);
  assert.equal(calls[2][0], `/client/plugins/ai-itrade/business-overview/marketing-results?enterpriseId=enterprise+A&days=7&asOf=${encodeURIComponent(asOf)}&page=2&pageSize=20`);
  calls.forEach(([, options]) => { assert.equal(options.signal, signal); assert.equal(options.method, undefined); assert.equal(options.body, undefined); });
});

test("original fence drops late success and late 401 without invalidating new identity", async () => {
  for (const denial of [false, true]) {
    const waiting = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createBusinessOverviewApi(() => waiting.promise, fence, () => denied++);
    const load = api.overview({ enterpriseId: "enterprise-A", days: 30 }); fence.invalidate(); fence.activate();
    if (denial) waiting.reject({ status: 401 }); else waiting.resolve(snapshot());
    await assert.rejects(load, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
});

test("current SDK 403 invalidates original fence and reports denial exactly once", async () => {
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createBusinessOverviewApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(api.overview({ enterpriseId: "enterprise-A", days: 30 }), e => e.status === 403);
  assert.equal(denied, 1); assert.throws(() => fence.begin());
});

test("actual metric and pagination handlers pass unchanged overview asOf and server totals", async () => {
  const f = fixture(); await f.controller.start();
  await buttons(f).find(b => b.props["aria-label"]?.startsWith("营销任务：")).props.onClick();
  // UI handlers intentionally return void; controller state updates synchronously after the Promise settles.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.controller.getSnapshot().details.total, 21);
  buttons(f).find(b => text(b) === "下一页").props.onClick(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.calls.filter(c => c[0] === "details").map(c => [c[1].page, c[1].asOf, c[1].days, c[1].pageSize]), [[1, snapshot().asOf, 30, 20], [2, snapshot().asOf, 30, 20]]);
  assert.match(html(f), /共 21 条/); assert.equal(buttons(f).find(b => text(b) === "下一页").props.disabled, true);
});

test("window switch clears counts, selected metric, detail and prior asOf before loading", async () => {
  const pending = deferred(), f = fixture(); await f.controller.start(); await f.controller.selectMetric("marketing-tasks");
  f.controller.setApi({ ...f.api, overview: q => { f.calls.push(["new", q]); return pending.promise; } });
  const load = f.controller.refresh(7), s = f.controller.getSnapshot();
  assert.equal(s.overview, null); assert.equal(s.details, null); assert.equal(s.selectedMetric, null); assert.equal(s.pending, "overview");
  assert.equal(f.calls.at(-1)[1].asOf, undefined); assert.equal(html(f).includes("合成营销记录"), false);
  pending.resolve(snapshot({ days: 7, asOf: "2026-11-29T01:00:00.000Z" })); await load;
  await f.controller.selectMetric("marketing-tasks"); assert.equal(f.calls.at(-1)[1].asOf, "2026-11-29T01:00:00.000Z");
});

test("refresh begins a new unpinned server range and ignores superseded overview success", async () => {
  const old = deferred(); let count = 0;
  const f = fixture({ overview: () => ++count === 1 ? old.promise : Promise.resolve(snapshot({ days: 90 })) });
  const first = f.controller.start(); await f.controller.refresh(90);
  old.resolve(snapshot()); await first; assert.equal(f.controller.getSnapshot().overview.days, 90);
});

test("late detail success or denial after time-window switch cannot publish", async () => {
  for (const denial of [false, true]) {
    const pending = deferred(), f = fixture({ details: () => pending.promise }); await f.controller.start();
    const old = f.controller.selectMetric("marketing-tasks"); const signal = f.controller.getSnapshot();
    assert.equal(signal.pending, "details"); await f.controller.refresh(7);
    if (denial) pending.reject({ status: 403 }); else pending.resolve(details()); await old;
    const s = f.controller.getSnapshot(); assert.equal(s.days, 7); assert.equal(s.denied, false); assert.equal(s.details, null); assert.equal(s.error, null);
  }
});

test("duplicate pending metric clicks issue one request; selecting another metric cancels old request", async () => {
  const pending = deferred(); let calls = 0, signal;
  const f = fixture({ details: q => { calls++; signal = q.signal; return pending.promise; } }); await f.controller.start();
  const first = f.controller.selectMetric("marketing-tasks"); await f.controller.selectMetric("marketing-tasks"); assert.equal(calls, 1);
  f.controller.setApi({ ...f.api, details: async q => details(q, snapshot(), { items: [record({ id: "result-A" })] }) });
  await f.controller.selectMetric("marketing-results"); assert.equal(signal.aborted, true);
  pending.resolve(details()); await first; assert.equal(f.controller.getSnapshot().details.metricId, "marketing-results");
});

test("zero is a ready, drillable count; null is unavailable with explanation and no request", async () => {
  const value = snapshot(); value.metrics[0] = { ...value.metrics[0], value: 0 };
  const f = fixture({ overview: async () => value, details: async q => details(q, value, { items: [], total: 0 }) }); await f.controller.start();
  assert.match(html(f), /营销任务：0，查看明细/); assert.match(html(f), /活动统计尚未装配/); assert.match(html(f), /未接入/);
  await f.controller.selectMetric("campaign-drafts"); assert.equal(f.controller.getSnapshot().selectedMetric, null);
  await f.controller.selectMetric("marketing-tasks"); assert.match(html(f), /此范围内暂无可见记录/);
});

test("current 401/403 clears private statistics and detail, disables requests until remount", async () => {
  for (const status of [401, 403]) {
    const f = fixture(); await f.controller.start(); await f.controller.selectMetric("marketing-tasks");
    f.controller.setApi({ ...f.api, details: async () => { throw { status }; } }); await f.controller.page(2);
    const s = f.controller.getSnapshot(); assert.equal(s.overview, null); assert.equal(s.details, null); assert.equal(s.denied, true);
    assert.equal(html(f).includes("合成营销记录"), false); assert.match(html(f), /role="alert"/);
    const before = f.calls.length; await f.controller.refresh(); assert.equal(f.calls.length, before);
  }
});

test("empty, network failure and expired asOf remain distinct and recover through explicit refresh", async () => {
  const f = fixture({ overview: async () => { throw { status: 503 }; } }); await f.controller.start();
  assert.equal(f.controller.getSnapshot().overview, null); assert.match(html(f), /加载失败/);
  f.controller.setApi({ overview: async () => snapshot(), details: async () => { throw { status: 400 }; } }); await f.controller.refresh(); await f.controller.selectMetric("marketing-tasks");
  assert.match(html(f), /统计范围已失效/); assert.equal(f.controller.getSnapshot().details, null);
  f.controller.setApi({ ...f.api, overview: async () => snapshot() }); await f.controller.refresh(); assert.equal(f.controller.getSnapshot().error, null);
});

test("malformed/cross-enterprise/mixed-mode windows and metric values fail closed", () => {
  for (const patch of [{ enterpriseId: "enterprise-B" }, { synthetic: false }, { days: 7 }, { timeZone: "UTC" }, { to: "2026-11-30T00:00:00.000Z" }, { asOf: "2026-11-29T00:00:00Z" }, { metrics: [] }]) {
    assert.throws(() => validateOverview(snapshot(patch), "enterprise-A", 30, true));
  }
  for (const patch of [{ status: "ready", value: null }, { status: "unavailable", value: 0 }, { value: -1 }, { value: NaN }, { value: 1.2 }]) {
    const value = snapshot(); value.metrics[0] = { ...value.metrics[0], ...patch };
    assert.throws(() => validateOverview(value, "enterprise-A", 30, true));
  }
});

test("malformed detail page, different asOf/scope, duplicate rows and hostile targets never render", async () => {
  for (const patch of [{ enterpriseId: "enterprise-B" }, { asOf: "2026-11-29T01:00:00.000Z" }, { recordVisibility: "enterprise" }, { page: 2 }, { pageSize: 50 }, { total: null },
    { items: [record(), record()] }, { items: [record({ href: "https://external.invalid" })] }, { items: [record({ href: "/ai-itrade/marketing?recordId=another" })] },
    { items: [record({ createdAt: snapshot().to })] }, { items: [record({ kind: "trade" })] }]) {
    const f = fixture({ details: async q => details(q, snapshot(), patch) }); await f.controller.start(); await f.controller.selectMetric("marketing-tasks");
    assert.equal(f.controller.getSnapshot().details, null); assert.ok(f.controller.getSnapshot().error);
  }
});

test("navigation uses only loaded row id and controlled callback; no callback keeps action disabled", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.selectMetric("marketing-tasks");
  f.controller.open("unknown"); assert.equal(f.opened.length, 0);
  buttons(f).find(b => text(b) === "打开记录").props.onClick();
  assert.deepEqual(f.opened, [{ id: "item-A", recordId: "record-A", kind: "marketing", href: record().href }]);
  f.controller.setOnOpenRecord(); f.props.onOpenRecord = undefined; f.controller.open("item-A"); assert.equal(f.opened.length, 1);
  assert.equal(buttons(f).find(b => text(b) === "打开记录").props.disabled, true);
  for (const href of ["javascript:alert(1)", "//external.invalid", "/admin", "/ai-itrade/marketing#bad", "/ai-itrade/marketing?recordId=record-A&next=https://external.invalid"]) assert.equal(safeRecordTarget(record({ href })), false);
});

test("dispose clears private data and drops late responses; StrictMode setup can restart", async () => {
  const waiting = deferred(); let count = 0;
  const f = fixture({ overview: () => ++count === 1 ? waiting.promise : Promise.resolve(snapshot()) });
  const old = f.controller.start(); f.controller.dispose(); assert.equal(f.controller.getSnapshot().overview, null);
  await f.controller.start(); waiting.reject({ status: 401 }); await old;
  assert.ok(f.controller.getSnapshot().overview); assert.equal(f.controller.getSnapshot().denied, false);
  f.controller.dispose(); assert.equal(f.controller.getSnapshot().overview, null);
});

test("identity, enterprise and synthetic mode are synchronous React remount boundaries", () => {
  const f = fixture(), key = renderWithHooks(BusinessOverview, f.props).key;
  assert.notEqual(key, renderWithHooks(BusinessOverview, { ...f.props, sessionKey: "session-B" }).key);
  assert.notEqual(key, renderWithHooks(BusinessOverview, { ...f.props, enterprise: { ...f.props.enterprise, id: "enterprise-B" } }).key);
  assert.notEqual(key, renderWithHooks(BusinessOverview, { ...f.props, enterprise: { ...f.props.enterprise, synthetic: false } }).key);
  assert.match(renderToStaticMarkup(React.createElement(BusinessOverview, { ...f.props, sessionKey: "" })), /核验登录状态/);
});

test("server text is escaped and server time is displayed in Asia/Shanghai", async () => {
  const f = fixture({ details: async q => details(q, snapshot(), { items: [record({ title: "<script>secret()</script>" })] }) });
  await f.controller.start(); await f.controller.selectMetric("marketing-tasks");
  const markup = html(f); assert.equal(markup.includes("<script>"), false); assert.match(markup, /&lt;script&gt;/); assert.match(markup, /08:00:00/);
  assert.match(markup, /本人及明确分派的记录/); assert.doesNotMatch(markup, /合成测试数据/); assert.match(markup, /不代表完整经营指标/);
});
