import "./native-loader.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deferred, details, extensionRecord, snapshot } from "../business-overview-extension/test-fixtures.mjs";

const { createOperatingWorkspaceController } = await import("./state.ts");
const { mainActions, recentCategories, ruleGuidance } = await import("./model.ts");

test("actual serialized producer overview is accepted without an invented envelope; its pageSize=2 sample is not passed off as a pageSize=20 response", async () => {
  const sample = JSON.parse(readFileSync(new URL("./producer-sample.json", import.meta.url), "utf8"));
  assert.equal(sample.serverProduced, true); assert.equal(sample.sourceSha, "844e37664f6b07e97098935a62abb9c4f9120227");
  const c = createOperatingWorkspaceController({ enterpriseId: sample.overview.enterpriseId, synthetic: true, api: {
    overview: async () => sample.overview, details: async () => sample.details,
  } });
  await c.start();
  assert.deepEqual(c.getSnapshot().overview, sample.overview);
  await c.selectMetric("marketing-tasks");
  assert.equal(c.getSnapshot().details, null); assert.ok(c.getSnapshot().error);
  assert.equal(sample.details.pageSize, 2);
});

function fixture(patch = {}) {
  const calls = [], opened = [];
  const api = {
    overview: async query => { calls.push(["overview", query]); return snapshot({ days: query.days }); },
    details: async query => { calls.push(["details", query]); return details(query, snapshot({ days: query.days, asOf: query.asOf })); },
    ...patch,
  };
  const controller = createOperatingWorkspaceController({ api, enterpriseId: "enterprise-A", synthetic: true, onOpenRecord: row => opened.push(row) });
  return { controller, calls, api, opened };
}

test("eight producer metrics share the original single asOf; lists are on demand and use server totals", async () => {
  const f = fixture(); await f.controller.start();
  assert.equal(f.calls.length, 1); assert.equal(f.controller.getSnapshot().overview.metrics.length, 8);
  assert.strictEqual(f.controller.getSnapshot(), f.controller.getSnapshot(), "external store snapshot must remain stable");
  for (const category of recentCategories) {
    // Original producer fixtures choose the proper record kind for each real metric.
    f.controller.setApi({ ...f.api, details: async query => {
      f.calls.push(["details", query]);
      const page = details(query, snapshot({ days: query.days, asOf: query.asOf }));
      if (query.metricId === "trade-documents" || query.metricId === "review-reports") page.items = [{
        ...page.items[0], kind: "trade", href: "/ai-itrade/trade-documents?recordId=record-A",
      }];
      return page;
    } });
    await f.controller.selectMetric(category.id);
    const query = f.calls.at(-1)[1];
    assert.equal(query.asOf, f.controller.getSnapshot().overview.asOf);
    assert.equal(query.pageSize, 20); assert.equal(query.page, 1);
    assert.equal(f.controller.getSnapshot().details.total, 21, "never derive total from the one displayed fixture row");
  }
  await f.controller.page(2); assert.equal(f.calls.at(-1)[1].page, 2);
  const count = f.calls.length; await f.controller.page(3); assert.equal(f.calls.length, count);
});

test("refresh aborts detail reads, clears counts immediately and discards an API that ignores abort", async () => {
  const waiting = deferred(), f = fixture(); await f.controller.start();
  let detailSignal;
  f.controller.setApi({ ...f.api, details: query => { detailSignal = query.signal; return waiting.promise; } });
  const oldRead = f.controller.selectMetric("lead-records");
  assert.equal(f.controller.getSnapshot().pending, "details");
  const next = deferred();
  f.controller.setApi({ ...f.api, overview: () => next.promise });
  const refresh = f.controller.refresh(7);
  assert.equal(detailSignal.aborted, true); assert.equal(f.controller.getSnapshot().overview, null);
  assert.equal(f.controller.getSnapshot().details, null);
  next.resolve(snapshot({ days: 7 })); await refresh;
  waiting.resolve(details({ metricId: "lead-records" })); await oldRead;
  assert.equal(f.controller.getSnapshot().days, 7); assert.equal(f.controller.getSnapshot().details, null);
  assert.equal(f.controller.getSnapshot().overview.days, 7);
});

test("401 and 403 revoke all private data and stop subsequent reads, while preserving safe CID", async () => {
  for (const status of [401, 403]) {
    const f = fixture(); await f.controller.start();
    f.controller.setApi({ ...f.api, details: async () => { throw { status, correlationId: "cid-b23.denied:1" }; } });
    await f.controller.selectMetric("marketing-tasks");
    const state = f.controller.getSnapshot();
    assert.equal(state.denied, true); assert.equal(state.overview, null); assert.equal(state.details, null);
    assert.equal(state.correlationId, "cid-b23.denied:1");
    const previous = f.calls.length; await f.controller.refresh(); await f.controller.page();
    assert.equal(f.calls.length, previous);
  }
});

test("failed/invalid detail clears previous rows, retries stay on original page and asOf, CID never renders arbitrary text", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.selectMetric("publication-records");
  f.controller.setApi({ ...f.api, details: async () => { throw { status: 503, correlationId: "<script>bad</script>" }; } });
  await f.controller.page(2);
  assert.equal(f.controller.getSnapshot().details, null); assert.equal(f.controller.getSnapshot().requestedPage, 2);
  assert.equal(f.controller.getSnapshot().correlationId, null); assert.match(f.controller.getSnapshot().error, /加载失败/);
  f.controller.setApi(f.api); await f.controller.page();
  assert.equal(f.calls.at(-1)[1].page, 2); assert.equal(f.calls.at(-1)[1].asOf, f.controller.getSnapshot().overview.asOf);
  f.controller.setApi({ ...f.api, details: async query => details(query, snapshot(), { recordVisibility: "enterprise" }) });
  await f.controller.page(1); assert.equal(f.controller.getSnapshot().details, null);
});

test("disposed identity rejects late success and denial metadata; safe extension opener retains parent IDs", async () => {
  const waiting = deferred(), f = fixture({ overview: () => waiting.promise });
  const load = f.controller.start(); f.controller.dispose();
  waiting.reject({ status: 403, correlationId: "stale-cid" }); await load;
  assert.equal(f.controller.getSnapshot().denied, false); assert.equal(f.controller.getSnapshot().correlationId, null);
  const current = fixture(); await current.controller.start(); await current.controller.selectMetric("lead-records");
  current.controller.open("lead-A");
  const row = extensionRecord("lead");
  assert.deepEqual(current.opened, [{ id: row.id, recordId: row.recordId, kind: row.kind, href: row.href, campaignId: row.campaignId, publicationId: row.publicationId }]);
});

test("unavailable and empty remain distinct, range mismatches rejected by the original validator", async () => {
  const f = fixture(); await f.controller.start();
  const n = f.calls.length; await f.controller.selectMetric("campaign-drafts"); assert.equal(f.calls.length, n);
  f.controller.setApi({ ...f.api, details: async query => details(query, snapshot(), { items: [], total: 0 }) });
  await f.controller.selectMetric("marketing-tasks"); assert.equal(f.controller.getSnapshot().details.total, 0);
  f.controller.setApi({ ...f.api, details: async query => details(query, snapshot(), { asOf: "2026-11-28T00:00:00.000Z" }) });
  await f.controller.page(); assert.equal(f.controller.getSnapshot().details, null); assert.ok(f.controller.getSnapshot().error);
});

test("authorized navigation only; explanatory rules do not invent risks, pending work or unavailable zeros", () => {
  assert.deepEqual(mainActions([]), []);
  const entries = [{ id: "marketing", label: "营销", href: "/ai-itrade/marketing" }, { id: "trade", label: "贸易", href: "https://other.invalid" },
    { id: "analysis", label: "分析", href: "/ai-itrade/analysis" }];
  assert.deepEqual(mainActions(entries).map(item => item.href), ["/ai-itrade/marketing", "/ai-itrade/analysis"]);
  assert.equal(mainActions([{ id: "trade", label: "x", href: "/ai-itrade/\\other.invalid" }]).length, 0);
  const overview = snapshot();
  overview.metrics = overview.metrics.map(item => item.id === "marketing-tasks" ? { ...item, value: 0 }
    : item.id === "lead-records" ? { ...item, value: null, status: "unavailable", reason: "DATA_SOURCE_NOT_INSTALLED" } : item);
  const text = ruleGuidance(overview).map(rule => rule.text).join("\n");
  assert.match(text, /为 0/); assert.match(text, /暂不可用：DATA_SOURCE_NOT_INSTALLED/);
  assert.doesNotMatch(text, /null|风险为|待办为|线索记录数为 0/);
});

test("source confines identity reset, persistence, side effects and record links to existing owners", () => {
  const source = readFileSync(new URL("./operating-workspace.tsx", import.meta.url), "utf8");
  assert.match(source, /key=\{JSON.stringify\(\[props.sessionKey, props.enterprise.id, props.enterprise.synthetic\]\)\}/);
  assert.match(source, /controller.dispose\(\)/);
  assert.match(source, /c.open\(row.id\)/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|\.create\(|\.submit\(|setInterval/);
});
