import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { deferred, details, extensionRecord, snapshot } from "./test-fixtures.mjs";
import { snapshot as originalSnapshot } from "../business-overview/test-fixtures.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessOverviewV2, BusinessOverviewViewV2 } = require("./business-overview-v2.tsx");
const { createBusinessOverviewControllerV2 } = require("./state.ts");
const { createBusinessOverviewApiV2 } = require("./api.ts");
const { safeRecordTargetV2, validateOverviewV2, validateDetailsV2 } = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

test("B44 manual lead keeps its exact parent target without a publication; publication still requires its own id", () => {
  const row = extensionRecord("lead", { publicationId: null });
  assert.equal(safeRecordTargetV2(row), true);
  const overview = snapshot(), page = details({ metricId: "lead-records" }, overview, { items: [row] });
  assert.equal(validateDetailsV2(page, overview, "lead-records", 1).items[0].publicationId, null);
  assert.equal(safeRecordTargetV2({ ...row, publicationId: undefined }), false);
  assert.equal(safeRecordTargetV2({ ...row, href: "/ai-itrade/campaigns?leadId=other&recordId=record-A" }), false);
  assert.equal(safeRecordTargetV2(extensionRecord("publication", { publicationId: null })), false);
});

function fixture(overrides = {}) {
  const calls = [], opened = [], api = {
    overview: async q => { calls.push(["overview", q]); return snapshot({ days: q.days }); },
    details: async q => { calls.push(["details", q]); return details(q, snapshot({ days: q.days, asOf: q.asOf })); }, ...overrides,
  };
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业A", synthetic: true }, sessionKey: "session-A", onOpenRecord: row => opened.push(row) };
  const controller = createBusinessOverviewControllerV2({ api, enterpriseId: "enterprise-A", synthetic: true, onOpenRecord: props.onOpenRecord });
  return { api, calls, opened, props, controller };
}
const html = f => renderToStaticMarkup(React.createElement(BusinessOverviewViewV2, { props: f.props, state: f.controller.getSnapshot(), controller: f.controller }));

test("v2 explicitly selects existing GET routes and shares the original authenticated identity fence", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createBusinessOverviewApiV2(async (...args) => { calls.push(args); return {}; }, fence);
  const signal = new AbortController().signal, asOf = snapshot().asOf;
  await api.overview({ enterpriseId: "enterprise A", days: 7, signal });
  await api.details({ enterpriseId: "enterprise A", days: 7, asOf, metricId: "lead-records", page: 2, pageSize: 20, signal });
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/business-overview?enterpriseId=enterprise+A&days=7&v=2");
  assert.equal(calls[1][0], `/client/plugins/ai-itrade/business-overview/lead-records?enterpriseId=enterprise+A&days=7&asOf=${encodeURIComponent(asOf)}&v=2&page=2&pageSize=20`);
  assert.ok(calls.every(([, options]) => options.signal === signal && !options.method && !options.body));
  const wait = deferred(), stale = createBusinessOverviewApiV2(() => wait.promise, fence);
  const old = stale.overview({ enterpriseId: "enterprise-A", days: 30 }); fence.invalidate(); fence.activate(); wait.resolve(snapshot());
  await assert.rejects(old, e => e.code === "UI_RESPONSE_STALE");
});

test("eight-card schema requires explicit version, preserves six old values and honest publication/lead labels", async () => {
  assert.throws(() => validateOverviewV2(originalSnapshot(), "enterprise-A", 30, true));
  for (const patch of [{ schemaVersion: 1 }, { schemaVersion: "2" }, { enterpriseId: "enterprise-B" }, { synthetic: false }, { metrics: [] }])
    assert.throws(() => validateOverviewV2(snapshot(patch), "enterprise-A", 30, true));
  const f = fixture(); await f.controller.start(); const s = f.controller.getSnapshot();
  assert.deepEqual(s.overview.metrics.slice(0, 6), originalSnapshot().metrics);
  const markup = html(f); assert.match(markup, /发布记录数（含已撤回）/); assert.match(markup, /线索记录数/);
  assert.match(markup, /不代表当前有效链接/); assert.match(markup, /不代表唯一客户数或成交数/);
  assert.equal((markup.match(/<summary>统计口径<\/summary>/g) ?? []).length, 8);
});

test("new metrics retain server asOf on pagination and only loaded exact child+parent links can open", async () => {
  const f = fixture(); await f.controller.start();
  for (const metricId of ["publication-records", "lead-records"]) {
    await f.controller.selectMetric(metricId); await f.controller.page(2); f.controller.open("unknown");
    const row = f.controller.getSnapshot().details.items[0]; f.controller.open(row.id);
    assert.deepEqual(f.opened.at(-1), { id: row.id, recordId: row.recordId, kind: row.kind, href: row.href, campaignId: row.campaignId, publicationId: row.publicationId });
    assert.ok(f.calls.filter(c => c[0] === "details").every(c => c[1].asOf === snapshot().asOf && c[1].pageSize === 20));
  }
  assert.equal(f.opened.length, 2);
  for (const kind of ["publication", "lead"]) {
    const row = extensionRecord(kind); assert.equal(safeRecordTargetV2(row), true);
    for (const href of ["/ai-itrade/campaigns", row.href.replace("record-A", "other"), row.href.replace(`${kind}-A`, "other"), row.href + "&redirect=https://invalid",
      row.href + "&recordId=other", "https://example.invalid" + row.href, "javascript:alert(1)", row.href + "#bad"]) assert.equal(safeRecordTargetV2({ ...row, href }), false);
  }
});

test("extension details reject malformed version, scope, status, wrong metric kind, timestamp and private links", () => {
  for (const patch of [{ schemaVersion: 1 }, { enterpriseId: "enterprise-B" }, { page: 2 }, { asOf: "2026-11-29T01:00:00.000Z" },
    { items: [extensionRecord("lead")] }, { items: [extensionRecord("publication", { status: "closed" })] },
    { items: [extensionRecord("publication", { publicationId: "other" })] }, { items: [extensionRecord("publication", { createdAt: snapshot().to })] },
    { items: [extensionRecord("publication", { href: "/ai-itrade/campaigns?publicationId=other&recordId=record-A" })] }]) {
    assert.throws(() => validateDetailsV2(details({}, snapshot(), patch), snapshot(), "publication-records", 1));
  }
  for (const status of ["new", "contacted", "qualified", "closed"]) assert.doesNotThrow(() => validateDetailsV2(
    details({ metricId: "lead-records" }, snapshot(), { items: [extensionRecord("lead", { status })] }), snapshot(), "lead-records", 1));
});

test("new metric unavailable null remains disabled while ready zero loads a genuine empty response", async () => {
  const value = snapshot(); value.metrics[6] = { ...value.metrics[6], status: "unavailable", value: null, reason: "DATA_SOURCE_NOT_INSTALLED" };
  value.metrics[7] = { ...value.metrics[7], value: 0 };
  const f = fixture({ overview: async () => value, details: async q => details(q, value, { total: 0, items: [] }) });
  await f.controller.start(); await f.controller.selectMetric("publication-records"); assert.equal(f.controller.getSnapshot().selectedMetric, null);
  assert.match(html(f), /未接入/); await f.controller.selectMetric("lead-records"); assert.match(html(f), /此范围内暂无可见记录/);
});

test("failure recovery, member denial and late old enterprise/session responses cannot retain private rows", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.selectMetric("lead-records");
  f.controller.setApi({ ...f.api, details: async () => { throw { status: 503 }; } }); await f.controller.page(2);
  assert.equal(f.controller.getSnapshot().details, null); assert.match(html(f), /加载失败/);
  f.controller.setApi({ ...f.api, details: async () => { throw { status: 403 }; } }); await f.controller.page();
  assert.equal(f.controller.getSnapshot().overview, null); assert.equal(f.controller.getSnapshot().denied, true);
  const waiting = deferred(), previous = fixture({ overview: () => waiting.promise }); const load = previous.controller.start(); previous.controller.dispose();
  waiting.resolve(snapshot({ enterpriseId: "enterprise-B" })); await load; assert.equal(previous.controller.getSnapshot().overview, null);
  const key = renderWithHooks(BusinessOverviewV2, f.props).key;
  for (const props of [{ ...f.props, sessionKey: "new-session" }, { ...f.props, enterprise: { ...f.props.enterprise, id: "enterprise-B" } },
    { ...f.props, enterprise: { ...f.props.enterprise, synthetic: false } }]) assert.notEqual(renderWithHooks(BusinessOverviewV2, props).key, key);
});

test("changing windows clears eight counts/details immediately and rejects a stale v1 fallback", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.selectMetric("publication-records");
  const waiting = deferred(); f.controller.setApi({ ...f.api, overview: () => waiting.promise });
  const load = f.controller.refresh(7); assert.equal(f.controller.getSnapshot().overview, null); assert.equal(f.controller.getSnapshot().details, null);
  waiting.resolve(originalSnapshot({ days: 7 })); await load;
  assert.equal(f.controller.getSnapshot().overview, null); assert.match(html(f), /加载失败/);
});
