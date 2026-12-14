import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { readFileSync } from "node:fs";
import { details, snapshot } from "../business-overview-extension/test-fixtures.mjs";

const require = createRequire(import.meta.url);
let available = true;
try { for (const name of ["ts-node", "react", "react-dom/server"]) require.resolve(name); }
catch { available = false; }

test("SSR: producer overview, denial/CID, unavailable/zero, original record targets, and lazy analysis slot", {
  skip: available ? false : "NOT_RUN: this worktree has no independent ts-node/React dependencies; no root node_modules borrowed",
}, async () => {
  require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
    compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
  require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
  const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
  const { OperatingWorkspace, OperatingWorkspaceView } = require("./operating-workspace.tsx");
  const { createOperatingWorkspaceController } = require("./state.ts");
  const { AnalysisDecisionWorkspace } = require("../analysis-decision/analysis-decision-workspace.tsx");
  const sample = JSON.parse(readFileSync(new URL("./producer-sample.json", import.meta.url), "utf8")).overview;
  const api = { overview: async () => sample, details: async () => { throw new Error("No automatic details request"); } };
  const props = { api, enterprise: { id: sample.enterpriseId, name: "合成测试企业", synthetic: true }, sessionKey: "session-A", displayName: "合成用户",
    navigationItems: [{ id: "marketing", label: "营销", href: "/ai-itrade/marketing" }], onOpenRecord: () => {} };
  const c = createOperatingWorkspaceController({ api, enterpriseId: props.enterprise.id, synthetic: true });
  await c.start();
  const html = () => renderToStaticMarkup(React.createElement(OperatingWorkspaceView, { props, state: c.getSnapshot(), controller: c }));
  assert.match(html(), /经营工作台/); assert.match(html(), /你好，合成用户/); assert.doesNotMatch(html(), /合成测试数据/);
  assert.match(html(), /规则指引/); assert.match(html(), /贸易风险提醒/); assert.match(html(), /业务待办/);
  assert.equal((html().match(/<summary>统计口径<\/summary>/g) ?? []).length, 8);
  assert.doesNotMatch(html(), /当前没有待核对风险|ROI 为|成交额为/);
  const originalKey = renderWithHooks(OperatingWorkspace, props).key;
  assert.notEqual(renderWithHooks(OperatingWorkspace, { ...props, sessionKey: "session-B" }).key, originalKey);
  assert.notEqual(renderWithHooks(OperatingWorkspace, { ...props, enterprise: { ...props.enterprise, id: "enterprise-B" } }).key, originalKey);
  assert.notEqual(renderWithHooks(OperatingWorkspace, { ...props, enterprise: { ...props.enterprise, synthetic: false } }).key, originalKey);
  c.setApi({ ...api, details: async () => { throw { status: 403, correlationId: "cid-ssr-denied" }; } });
  await c.selectMetric("marketing-tasks"); assert.match(html(), /cid-ssr-denied/); assert.doesNotMatch(html(), /<summary>统计口径/);

  const states = snapshot();
  states.metrics = states.metrics.map(item => item.id === "marketing-tasks" ? { ...item, value: 0 } : item);
  const emptyApi = { overview: async () => states, details: async query => details(query, states, { total: 0, items: [] }) };
  const empty = createOperatingWorkspaceController({ api: emptyApi, enterpriseId: states.enterpriseId, synthetic: true });
  await empty.start(); await empty.selectMetric("marketing-tasks");
  const emptyHtml = renderToStaticMarkup(React.createElement(OperatingWorkspaceView, { props, state: empty.getSnapshot(), controller: empty }));
  assert.match(emptyHtml, /此范围内暂无可见记录/); assert.match(emptyHtml, /暂不可用/); assert.match(emptyHtml, /共 0 条/);

  let questionMounts = 0;
  const Questions = () => { questionMounts++; return React.createElement("p", null, "original questions slot"); };
  const portal = renderToStaticMarkup(React.createElement(AnalysisDecisionWorkspace, { overview: React.createElement("p", null, "original overview slot"), questions: React.createElement(Questions) }));
  assert.match(portal, /AI 分析决策/); assert.match(portal, /original overview slot/); assert.doesNotMatch(portal, /original questions slot/);
  assert.equal(questionMounts, 0); assert.match(portal, /role="tab"/); assert.match(portal, /role="tabpanel"/);
});
