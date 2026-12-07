import assert from "node:assert/strict";
import test from "node:test";
import { require } from "./locales-runtime.mjs";
import { snapshot, extensionRecord, deferred } from "../business-overview-extension/test-fixtures.mjs";
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { createOperatingSummaryApi } = require("./summary-api.ts");
const { createOperatingSummaryController, validateSummary } = require("./summary-state.ts");
const { OperatingSummaryPanels } = require("./summary-panels.tsx");
const { OperatingCockpitView } = require("./index.tsx");
const { createOperatingWorkspaceController } = require("../operating-workspace/state.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const { messages } = require("./messages.ts");
const scope = snapshot();
function summary(patch = {}) {
  const record = id => ({ id, recordId: id, kind: "trade", title: "Raw document " + id, createdAt: "2026-11-28T00:00:00.000Z", href: "/ai-itrade/trade-documents?recordId=" + id });
  return { enterpriseId: scope.enterpriseId, days: scope.days, from: scope.from, to: scope.to, asOf: scope.asOf,
    timeZone: scope.timeZone, synthetic: scope.synthetic, recordVisibility: scope.recordVisibility,
    readAt: scope.asOf, limit: 20,
    documents: { total: 2, loaded: 2, items: [
      { record: record("doc-A"), state: "analyzed", analysisId: "analysis-A", checks: [{ id: "gap-A", kind: "data-gap", title: "Original check <script>" }] },
      { record: record("doc-B"), state: "needs-analysis", analysisId: null, checks: [] },
    ] }, leads: { total: 4, loaded: 4, items: ["new", "contacted", "qualified", "closed"].map((status, i) => extensionRecord("lead", { id: "lead-" + i, status, href: `/ai-itrade/campaigns?leadId=lead-${i}&recordId=record-A` })) }, ...patch };
}
function fixture(api = { read: async () => summary() }) {
  const opened = [], c = createOperatingSummaryController({ api, scope, onOpenRecord: row => opened.push(row) });
  return { c, opened };
}
const render = (locale, state, controller) => renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(OperatingSummaryPanels, { state, controller, openAllowed: true })));

test("saved checks, missing analyses and actual statuses render five locales without rewriting originals", async () => {
  const f = fixture(); await f.c.start(); const state = f.c.getSnapshot(), original = JSON.stringify(state);
  for (const locale of ["zh", "en", "id", "th", "vi"]) {
    const html = render(locale, state, f.c), t = (text, values) => businessText(locale, messages, text, values);
    for (const label of ["已保存分析待核对项", "待分析文档", "待继续跟进线索", "业务待办"])
      assert.ok(html.includes(t(label)), `${locale}: ${label}`);
    assert.ok(html.includes(t("已载入窗口内最近 {value0} / {value1} 条线索；待跟进 {value2}，已联系 {value3}。", { value0: 4, value1: 4, value2: 1, value3: 1 })));
    assert.ok(html.includes(t("已载入窗口内最近 {value0} / {value1} 份文档。", { value0: 2, value1: 2 })));
    assert.match(html, /Original check &lt;script&gt;/); assert.match(html, /Raw document doc-A/);
    assert.doesNotMatch(html, /汇总未接入|外部渠道未接入|没有风险/);
    assert.equal(JSON.stringify(state), original);
  }
  f.c.open("doc-A"); f.c.open("lead-0");
  assert.equal(f.opened[0].href, "/ai-itrade/trade-documents?recordId=doc-A");
  assert.deepEqual(f.opened[1], { kind: "lead", id: "lead-0", recordId: "record-A", campaignId: "campaign-A", publicationId: "publication-A", href: "/ai-itrade/campaigns?leadId=lead-0&recordId=record-A" });
  f.c.dispose();
});
test("empty authorized scope renders zero, while error/unavailable renders no counts and can retry", async () => {
  const f = fixture({ read: async () => summary({ documents: { loaded: 0, total: 0, items: [] }, leads: { loaded: 0, total: 0, items: [] } }) });
  await f.c.start(); const empty = render("zh", f.c.getSnapshot(), f.c);
  assert.equal((empty.match(/<strong>0<\/strong>/g) || []).length, 3);
  f.c.setApi({ read: async () => { throw { status: 503 }; } }); await f.c.refresh();
  const failed = render("zh", f.c.getSnapshot(), f.c);
  assert.match(failed, /当前不能判断数量/); assert.doesNotMatch(failed, /<strong>0<\/strong>|暂无此类核对项/);
  f.c.setApi({ read: async () => summary() }); await f.c.refresh(); assert.ok(f.c.getSnapshot().value); f.c.dispose();
});
test("replacing scope aborts and discards late success/denial even if the source ignores abort", async () => {
  for (const deny of [false, true]) {
    const waiting = deferred(); let signal;
    const f = fixture({ read: q => { signal = q.signal; return waiting.promise; } });
    const old = f.c.start(); f.c.dispose(); assert.equal(signal.aborted, true);
    if (deny) waiting.reject({ status: 403 }); else waiting.resolve(summary());
    await old; assert.deepEqual(f.c.getSnapshot(), { value: null, pending: false, denied: false, error: null });
    f.c.open("doc-A"); assert.deepEqual(f.opened, []);
  }
  const waiting = deferred(), f = fixture(); await f.c.start();
  f.c.setApi({ read: () => waiting.promise }); const old = f.c.refresh(); assert.equal(f.c.getSnapshot().value, null);
  f.c.setApi({ read: async () => summary({ documents: { loaded: 0, total: 0, items: [] } }) }); await f.c.refresh();
  waiting.resolve(summary()); await old; assert.equal(f.c.getSnapshot().value.documents.loaded, 0); f.c.dispose();
});
test("401/403 revoke all summary data and disable reads/open; the cockpit hides metrics and recent private records", async () => {
  for (const status of [401, 403]) {
    let reads = 0; const f = fixture(); await f.c.start();
    f.c.setApi({ read: async () => { reads++; throw { status }; } }); await f.c.refresh();
    assert.equal(f.c.getSnapshot().denied, true); assert.equal(f.c.getSnapshot().value, null);
    await f.c.refresh(); f.c.open("doc-A"); assert.equal(reads, 1); assert.deepEqual(f.opened, []);
    const c = createOperatingWorkspaceController({ api: { overview: async () => scope }, enterpriseId: scope.enterpriseId }); await c.start();
    const html = renderToStaticMarkup(React.createElement(OperatingCockpitView, { props: { navigationItems: [], displayName: "Raw user", recentRecords: () => "PRIVATE-RECENT" }, state: c.getSnapshot(), controller: c, summaryState: f.c.getSnapshot() }));
    assert.doesNotMatch(html, /PRIVATE-RECENT|查看记录明细|Raw user|<strong>0<\/strong>/); c.dispose(); f.c.dispose();
  }
});
test("malformed/foreign ranges, unknown statuses and unsafe original-record links are refused", () => {
  for (const patch of [{ enterpriseId: "other" }, { synthetic: !scope.synthetic }, { recordVisibility: "enterprise" }, { days: 7 }, { readAt: "invalid" }, { limit: 100 }, { asOf: "2026-11-01T00:00:00.000Z" }])
    assert.throws(() => validateSummary(summary(patch), scope));
  const foreign = summary(); foreign.documents.items[0].record.href = "https://example.invalid"; assert.throws(() => validateSummary(foreign, scope));
  const invalidStatus = summary(); invalidStatus.leads.items[0].status = "sent"; assert.throws(() => validateSummary(invalidStatus, scope));
  const truncated = summary(); truncated.documents.total = 21; assert.throws(() => validateSummary(truncated, scope), "Partial pages must be explicitly complete up to limit");
});
test("adapter uses the original request/fence and never lets an obsolete denial revoke a newer identity", async () => {
  const fence = new SideEffectFence(); fence.activate(); let path, init, denied = 0;
  const api = createOperatingSummaryApi(async (p, i) => { path = p; init = i; return summary(); }, fence, () => denied++);
  const abort = new AbortController(), value = await api.read({ enterpriseId: scope.enterpriseId, days: 7, signal: abort.signal });
  assert.equal(path, `/client/plugins/ai-itrade/operating-summary?enterpriseId=${scope.enterpriseId}&days=7`); assert.equal(init.signal, abort.signal);
  fence.deliver(value, () => {});
  const waiting = deferred(), oldApi = createOperatingSummaryApi(() => waiting.promise, fence, () => denied++);
  const old = oldApi.read({ enterpriseId: scope.enterpriseId, days: 7 }); fence.invalidate(); fence.activate(); waiting.reject({ status: 403 });
  await assert.rejects(old, error => error.name === "AbortError"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  const refused = createOperatingSummaryApi(async () => { throw { status: 403 }; }, fence, () => denied++);
  await assert.rejects(refused.read({ enterpriseId: scope.enterpriseId, days: 7 })); assert.equal(denied, 1); assert.throws(() => fence.begin());
});
