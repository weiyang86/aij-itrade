import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { apiDouble, detail, empty, page } from "./test-fixtures.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { SavedDecision, AnalysisReportsView, AnalysisReports } = require("./reports.tsx");
const { createDecisionController } = require("./state.ts");
const permissions = { operate: true, export: true, execute: true, readRun: true };
function fixture(api = apiDouble(), patch = {}) {
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业", synthetic: true }, sessionKey: "session-A", days: 30, permissions, onDownload: () => {}, ...patch };
  const controller = createDecisionController({ ...props, enterpriseId: props.enterprise.id, synthetic: true, requestKey: () => "b44-synthetic-request-key" });
  const html = () => renderToStaticMarkup(React.createElement(AnalysisReportsView, { props, controller, state: controller.getSnapshot() }));
  return { props, controller, html };
}

test("saved report preview puts summary, eight exact findings and evidence-bound actions before definitions", () => {
  const d = detail(); d.answer.summary = "<img src=x onerror=alert()>";
  const html = renderToStaticMarkup(React.createElement(SavedDecision, { detail: d, enterpriseName: "合成企业" }));
  assert.ok(html.indexOf("报告摘要</h3>") < html.indexOf("重点发现</h3>")); assert.ok(html.indexOf("重点发现</h3>") < html.indexOf("AI 行动建议</h3>"));
  assert.ok(html.indexOf("AI 行动建议</h3>") < html.indexOf("完整报告依据"));
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img|<iframe|dangerouslySetInnerHTML/);
  for (const observation of d.answer.observations) assert.ok(html.includes(`>${observation.value}<small> 条</small>`));
  assert.match(html, /事实依据：线索记录数 · 8 条/); assert.match(html, /事实依据：发布记录数（含已撤回） · 7 条/);
  assert.doesNotMatch(html, /合成测试报告/); assert.match(html, /保存周期：最近 30 天/); assert.match(html, /Asia\/Shanghai/);
});

test("period mismatch is explicit and selected historical report drives preview, suggestions and download label", async () => {
  const f = fixture(); await f.controller.start(); await f.controller.open("decision-7"); const html = f.html();
  for (const text of ["正在查看已保存的 7 天报告", "当前生成周期与下方当前统计为 30 天", "预览和下载均使用这份 7 天报告", "保存周期：最近 7 天", "下载 Word 报告", "同步原报告", "报告历史"]) assert.ok(html.includes(text), text);
  assert.match(html, /aria-current="true"/); assert.match(html, /已保存分析报告预览/);
});

test("empty report is downloadable without invented AI; queued and failed offer original Run recovery", async () => {
  for (const status of ["empty", "queued", "running", "failed"]) {
    const d = status === "empty" ? empty() : detail(); if (status !== "empty") { d.question.status = status; d.answer = null; }
    const f = fixture(apiDouble({ list: async () => page([d.question]), detail: async () => d }));
    await f.controller.start(); await f.controller.open(d.question.id); const html = f.html();
    assert.doesNotMatch(html, /<h3[^>]*>AI 行动建议/);
    if (status === "empty") { assert.match(html, /未调用 AI/); assert.match(html, /下载 Word 报告<\/button>/); }
    else { assert.match(html, /同步原报告/); assert.match(html, /disabled="" title="报告完成或保存为空数据后可下载"/); }
  }
});

test("missing service and permissions explain concrete next steps without fabricating a result", async () => {
  const f = fixture(undefined, { permissions: { ...permissions, execute: false } }); await f.controller.start();
  assert.match(f.html(), /缺少 AI 执行权限，可阅读已有授权报告/); assert.match(f.html(), /未生成前不展示 AI 内容/);
  const html = renderToStaticMarkup(React.createElement(AnalysisReports, { ...f.props, api: undefined }));
  assert.match(html, /分析报告服务尚未接入/); assert.match(html, /下方仍可阅读已有授权统计和记录明细/); assert.doesNotMatch(html, /重点发现|AI 行动建议/);
});

test("session, enterprise, synthetic, permissions and download availability reset the private report session", () => {
  const { props } = fixture(), key = renderWithHooks(AnalysisReports, props).key;
  for (const patch of [{ sessionKey: "session-B" }, { enterprise: { ...props.enterprise, id: "enterprise-B" } },
    { enterprise: { ...props.enterprise, synthetic: false } }, { permissions: { ...permissions, export: false } }, { onDownload: undefined }])
    assert.notEqual(renderWithHooks(AnalysisReports, { ...props, ...patch }).key, key);
});
