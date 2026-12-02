import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// Root runs with its independently installed original packages; this worker borrows none.
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { LakehouseCockpit, LakehouseCockpitView } = require("./cockpit.tsx");
const { createGovernanceController } = require("./state.ts");
const sample = JSON.parse(readFileSync(new URL("./producer-sample.json", import.meta.url), "utf8"));
function fixture(patch = {}) {
  const api = { read: async () => structuredClone(sample.before), check: async () => structuredClone(sample.checked), repair: async () => structuredClone(sample.sourceRepaired), export: async () => structuredClone(sample.exported) };
  const props = { enterprise: { id: "enterprise-A", name: "合成企业" }, sessionKey: "identity-A", api, permissions: { view: true, operate: true, export: true, manage: true }, batchView: React.createElement("p", null, "Original batch owner"), ...patch };
  const controller = createGovernanceController({ api, enterpriseId: "enterprise-A", permissions: props.permissions });
  const html = state => renderToStaticMarkup(React.createElement(LakehouseCockpitView, { props, state: state ?? controller.getSnapshot(), controller }));
  return { props, controller, html };
}
test("actual producer SSR shows accurate KPI, four layers, queue and all inspector tabs", async () => {
  const f = fixture(); await f.controller.start(); const html = f.html();
  for (const label of ["75.0", "9 / 12", "3 项待处置", "逻辑图谱", "15", "18 条关系", "ODS", "DWD", "DWS", "ADS", "逻辑视图/未接入", "本地治理演练", "引用来源缺失", "线索国家编码未归一", "渠道回调事件重复", "字段与关系", "质量规则", "治理批次", "处置记录"]) assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /<iframe|<script|Original batch owner|href=/);
  assert.match(html, /data-motion="paused"/); assert.match(html, /role="tablist"/);
});
test("unloaded, readonly and denied SSR never invent counters or expose previous evidence", async () => {
  const f = fixture(); assert.match(f.html(), /等待服务端评估/); assert.doesNotMatch(f.html(), /75\.0/);
  const readonly = fixture({ permissions: { view: true, operate: false, export: false, manage: false } }); await readonly.controller.start();
  assert.match(readonly.html(), /只读模式/); assert.doesNotMatch(readonly.html(), /运行质量检查<\/button>/);
  const denied = fixture({ permissions: { view: false, operate: false, export: false, manage: false } });
  const loaded = { ...denied.controller.getSnapshot(), view: structuredClone(sample.before) };
  assert.match(denied.html(loaded), /当前无湖仓治理查看权限/); assert.doesNotMatch(denied.html(loaded), /K-016|source_ref|75\.0/);
});
test("evidence SSR uses current/server proposed rows and retains conflicts without active repair", async () => {
  const f = fixture(); await f.controller.start(); f.controller.openEvidence("source"); f.controller.confirm(true);
  const html = f.html({ ...f.controller.getSnapshot(), conflict: true, error: "版本冲突；输入已保留" });
  for (const label of ["K-016", "IND-equipment-1@V1", "规范修复预览", "原始证据", "重读并保留输入", "载入当前版本证据", "checked=\"\""]) assert.ok(html.includes(label), label);
  assert.match(html, /disabled=""[^>]*>补齐来源并复核/);
});
test("identity, enterprise and permission changes remount all local state", () => {
  const f = fixture(), key = LakehouseCockpit(f.props).key;
  for (const patch of [{ sessionKey: "identity-B" }, { enterprise: { id: "enterprise-B", name: "另一个合成企业" } }, { permissions: { ...f.props.permissions, operate: false } }]) assert.notEqual(LakehouseCockpit({ ...f.props, ...patch }).key, key);
});
