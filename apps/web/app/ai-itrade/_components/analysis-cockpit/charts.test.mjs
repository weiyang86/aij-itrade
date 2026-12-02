import assert from "node:assert/strict";
import test from "node:test";
import { deriveCountCharts, countText, compositionIds } from "./charts.ts";
import { metricLabelsV2 } from "../business-overview-extension/types.ts";
import { validateOverviewV2 } from "../business-overview-extension/model.ts";
import { createBusinessOverviewControllerV2 } from "../business-overview-extension/state.ts";
import { deferred, snapshot } from "../business-overview-extension/test-fixtures.mjs";
import { sample, samples } from "./sample.mjs";

test("eight original model-validated totals and exact four-entity composition", () => {
  const input = sample(), validated = validateOverviewV2(input, input.enterpriseId, input.days, input.synthetic);
  const charts = deriveCountCharts(validated);
  assert.equal(charts.bars.length, 8);
  assert.deepEqual(charts.bars.map(row => [row.id, row.value, row.label]), validated.metrics.map(row => [row.id, row.value, metricLabelsV2[row.id]]));
  assert.deepEqual(charts.slices.map(row => row.id), compositionIds);
  if (charts.complete) {
    assert.equal(charts.total, validated.metrics.filter(row => compositionIds.includes(row.id)).reduce((sum, row) => sum + BigInt(row.value), 0n));
    assert.ok(Math.abs(charts.slices.reduce((sum, row) => sum + row.fraction, 0) - 1) < .000001);
  }
});

test("actual server-produced B25 response yields 30/24/37/6/25/37/4/3 and 107 distinct-entity entries", { skip: !samples && "NOT_RUN: provide B25_PRODUCER_SAMPLES or root producer artifact" }, () => {
  const input = sample(), charts = deriveCountCharts(validateOverviewV2(input, input.enterpriseId, 30, true));
  assert.equal(samples.serverProduced, true);
  assert.deepEqual(charts.bars.map(row => row.value), [30, 24, 37, 6, 25, 37, 4, 3]);
  assert.equal(charts.total, 107n);
  assert.equal(charts.max, 37);
});

test("any null constituent suppresses a misleading complete donut, total and every percentage", () => {
  for (const id of compositionIds) {
    const input = snapshot();
    input.metrics = input.metrics.map(row => ({ ...row, value: row.id === id ? null : 0, status: row.id === id ? "unavailable" : "ready" }));
    const charts = deriveCountCharts(validateOverviewV2(input, input.enterpriseId, input.days, true));
    assert.equal(charts.complete, false); assert.equal(charts.total, null); assert.equal(charts.empty, false);
    assert.ok(charts.slices.every(row => row.fraction === null));
    assert.equal(charts.bars.find(row => row.id === id).available, false);
    assert.equal(countText(null), "未接入");
  }
});

test("ready zero remains available and an all-zero snapshot yields an honest empty composition", () => {
  const input = snapshot(); input.metrics = input.metrics.map(row => ({ ...row, status: "ready", value: 0 }));
  const charts = deriveCountCharts(validateOverviewV2(input, input.enterpriseId, input.days, true));
  assert.ok(charts.bars.every(row => row.available && row.value === 0));
  assert.equal(charts.max, 0); assert.equal(charts.total, 0n); assert.equal(charts.empty, true);
  assert.ok(charts.slices.every(row => row.fraction === null)); assert.equal(countText(0), "0");
});

test("unavailable nonconstituent does not erase an otherwise complete four-entity donut", () => {
  const input = snapshot(); input.metrics = input.metrics.map(row => ({ ...row, value: row.id === "marketing-results" ? null : 1, status: row.id === "marketing-results" ? "unavailable" : "ready" }));
  const charts = deriveCountCharts(validateOverviewV2(input, input.enterpriseId, input.days, true));
  assert.equal(charts.complete, true); assert.equal(charts.total, 4n); assert.deepEqual(charts.slices.map(row => row.fraction), [.25, .25, .25, .25]);
});

test("large individually valid counts retain an exact composition total", () => {
  const input = snapshot(); input.metrics = input.metrics.map(row => ({ ...row, status: "ready", value: Number.MAX_SAFE_INTEGER }));
  const charts = deriveCountCharts(validateOverviewV2(input, input.enterpriseId, input.days, true));
  assert.equal(charts.total, BigInt(Number.MAX_SAFE_INTEGER) * 4n);
  assert.deepEqual(charts.slices.map(row => row.fraction), [.25, .25, .25, .25]);
});

test("original controller clears chart inputs immediately on window change and denial", async () => {
  const waiting = deferred(), first = snapshot(); let fail = false;
  const api = { overview: async query => query.days === 7 ? waiting.promise : first, details: async () => { if (fail) throw { status: 403 }; } };
  const controller = createBusinessOverviewControllerV2({ api, enterpriseId: first.enterpriseId, synthetic: true });
  await controller.start(); assert.equal(controller.getSnapshot().overview.metrics.length, 8);
  const next = controller.refresh(7); assert.equal(controller.getSnapshot().overview, null); assert.equal(controller.getSnapshot().details, null);
  waiting.resolve(snapshot({ days: 7 })); await next; fail = true; await controller.selectMetric("marketing-tasks");
  assert.equal(controller.getSnapshot().denied, true); assert.equal(controller.getSnapshot().overview, null); assert.equal(controller.getSnapshot().details, null);
  controller.dispose();
});
