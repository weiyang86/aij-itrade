import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { details, snapshot } from "../business-overview-extension/test-fixtures.mjs";
import { sample, samples } from "./sample.mjs";

const require = createRequire(import.meta.url);
let available = true;
for (const name of ["ts-node", "react", "react-dom/server"]) { try { require.resolve(name); } catch { available = false; } }
const options = { skip: !available && "NOT_RUN: this worktree has no independently installed React/ts-node dependencies" };
let React, renderToStaticMarkup, AnalysisCockpit, AnalysisCockpitView, AnalysisRecordDetails, createBusinessOverviewControllerV2;
if (available) {
  require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
    compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
  require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
  React = require("react"); ({ renderToStaticMarkup } = require("react-dom/server"));
  ({ AnalysisCockpit, AnalysisCockpitView, AnalysisRecordDetails } = require("./cockpit.tsx"));
  ({ createBusinessOverviewControllerV2 } = require("../business-overview-extension/state.ts"));
}
function fixture(input = sample(), patch = {}) {
  const api = { overview: async () => input, details: async query => details(query, input), ...patch };
  const props = { api, enterprise: { id: input.enterpriseId, name: "合成测试企业", synthetic: input.synthetic }, sessionKey: "synthetic-identity",
    questions: React.createElement("section", { "data-question-owner": true }, "原问数 owner 插槽"), onOpenRecord: () => {} };
  const controller = createBusinessOverviewControllerV2({ api, enterpriseId: input.enterpriseId, synthetic: input.synthetic });
  const html = () => renderToStaticMarkup(React.createElement(AnalysisCockpitView, { props, state: controller.getSnapshot(), controller }));
  return { props, controller, html };
}
test("real React SSR renders validated current counts and an honest missing-service state before folded legacy questions", options, async () => {
  const input = sample(), f = fixture(input); await f.controller.start(); const html = f.html();
  const { metricLabelsV2 } = require("../business-overview-extension/types.ts");
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  for (const text of ["AI 分析决策", "当前业务事实", "分析报告服务尚未接入", "原问数 owner 插槽", input.timeZone, "[from,to)"]) assert.ok(html.includes(text), text);
  assert.ok(html.indexOf("分析报告服务尚未接入") < html.indexOf("当前业务事实"));
  assert.match(html, /<details class="questions"><summary>/);
  assert.doesNotMatch(html, /记录条目合计|业务记录构成/);
  const cards = [...html.matchAll(/<article class="metric">([\s\S]*?)<\/article>/g)].map(match => match[1]);
  assert.equal(cards.length, input.metrics.length);
  for (const metric of input.metrics) {
    const value = metric.value === null ? "未接入" : metric.value.toLocaleString("zh-CN");
    const label = `${metricLabelsV2[metric.id]}：${value}，${metric.status === "ready" ? "查看明细" : "暂不可用"}`;
    const card = cards.find(card => card.includes(`aria-label="${label}"`));
    assert.ok(card, `Missing metric label/value: ${metric.id}`);
    assert.ok(card.includes(`<strong>${value}</strong>`), `Wrong visible count: ${metric.id}`);
  }
  assert.ok(html.includes(`当前统计 · 最近 ${input.days} 天`));
  for (const timestamp of [input.asOf, input.from, input.to]) assert.ok(html.includes(`dateTime="${timestamp}"`) || html.includes(`datetime="${timestamp}"`), timestamp);
  assert.ok(html.includes(input.recordVisibility === "enterprise" ? "当前授权企业记录" : "本人及明确分派的记录"));
  assert.equal(html.includes("合成测试数据"), input.synthetic);
  assert.doesNotMatch(html, /<iframe|线索与询盘趋势|重点市场分布|增长率|销售收入/);
  assert.match(html, /data-motion="paused"/);
});
test("real SSR preserves unavailable versus ready zero and safe literal strings", options, async () => {
  const input = snapshot(); input.metrics = input.metrics.map(row => ({ ...row, status: "ready", value: 0 }));
  const f = fixture(input); f.props.enterprise.name = "<img src=x onerror=alert(1)>"; await f.controller.start();
  assert.match(f.html(), /八项记录均为 0/); assert.match(f.html(), /营销任务：0，查看明细/); assert.doesNotMatch(f.html(), /<img/);
  input.metrics[0] = { ...input.metrics[0], value: null, status: "unavailable" }; await f.controller.refresh();
  assert.match(f.html(), /部分统计未接入/); assert.match(f.html(), /营销任务：未接入，暂不可用/);
  assert.doesNotMatch(f.html(), /class="percentage"/);
});
test("real SSR details use the original validated producer page, exact totals and bounded pagination", options, async () => {
  const input = sample(), page = structuredClone(samples?.details ?? details({ metricId: "marketing-tasks" }, input));
  const f = fixture(input, { details: async () => page }); await f.controller.start(); await f.controller.selectMetric(page.metricId);
  const state = f.controller.getSnapshot(); assert.equal(state.error, null);
  const html = renderToStaticMarkup(React.createElement(AnalysisRecordDetails, { props: f.props, state, controller: f.controller }));
  assert.match(html, /指标记录明细表/); assert.match(html, /上一页/); assert.match(html, /下一页/);
  assert.ok(html.includes(`共 ${page.total.toLocaleString("zh-CN")} 条`)); assert.equal((html.match(/<tbody>[\s\S]*?<\/tbody>/g) ?? []).length, 1);
  for (const row of page.items) assert.ok(html.includes(row.id), row.id);
  assert.equal((html.match(/aria-label="打开记录：/g) ?? []).length, page.items.length);
});
test("real SSR denial clears every count; missing identity stays inert and session/enterprise/synthetic changes remount", options, async () => {
  const f = fixture(); await f.controller.start(); f.controller.setApi({ ...f.props.api, details: async () => { throw { status: 403 }; } });
  await f.controller.selectMetric("marketing-tasks"); const html = f.html();
  assert.match(html, /授权已失效/); assert.doesNotMatch(html, /八类业务处理记录条数|原问数 owner 插槽|分析报告服务尚未接入/);
  const key = renderWithHooks(AnalysisCockpit, f.props).key;
  for (const patch of [{ sessionKey: "next" }, { enterprise: { ...f.props.enterprise, id: "next" } }, { enterprise: { ...f.props.enterprise, synthetic: false } }]) assert.notEqual(renderWithHooks(AnalysisCockpit, { ...f.props, ...patch }).key, key);
  const empty = renderToStaticMarkup(React.createElement(AnalysisCockpit, { ...f.props, sessionKey: "" }));
  assert.match(empty, /请选择已授权企业/); assert.doesNotMatch(empty, /<select/);
});
