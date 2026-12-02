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
test("real React SSR renders actual model-validated counts, single heading, server bounds and always-present question slot", options, async () => {
  const f = fixture(); await f.controller.start(); const html = f.html();
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  for (const text of ["AI 分析决策", "各类业务处理记录", "业务记录构成", "记录条目合计", "原问数 owner 插槽", "Asia/Shanghai", "[from,to)", "合成测试数据"]) assert.ok(html.includes(text), text);
  if (samples) { assert.match(html, />107<\/strong>/); assert.match(html, />30<\/strong>/); assert.match(html, /当前授权企业记录/); }
  assert.doesNotMatch(html, /<iframe|线索与询盘趋势|重点市场分布|增长率|销售收入/);
  assert.match(html, /data-motion="paused"/);
});
test("real SSR preserves unavailable versus ready zero, empty composition and safe literal strings", options, async () => {
  const input = snapshot(); input.metrics = input.metrics.map(row => ({ ...row, status: "ready", value: 0 }));
  const f = fixture(input); f.props.enterprise.name = "<img src=x onerror=alert(1)>"; await f.controller.start();
  assert.match(f.html(), /四类记录均为 0/); assert.match(f.html(), /营销任务：0，查看明细/); assert.doesNotMatch(f.html(), /<img/);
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
  assert.match(html, /授权已失效/); assert.doesNotMatch(html, /八类业务处理记录条数/); assert.match(html, /原问数 owner 插槽/);
  const key = AnalysisCockpit(f.props).key;
  for (const patch of [{ sessionKey: "next" }, { enterprise: { ...f.props.enterprise, id: "next" } }, { enterprise: { ...f.props.enterprise, synthetic: false } }]) assert.notEqual(AnalysisCockpit({ ...f.props, ...patch }).key, key);
  const empty = renderToStaticMarkup(React.createElement(AnalysisCockpit, { ...f.props, sessionKey: "" }));
  assert.match(empty, /请选择已授权企业/); assert.doesNotMatch(empty, /<select/);
});
