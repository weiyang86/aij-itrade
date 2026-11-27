import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({
  project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
});
// The server renderer has no CSS bundler. Keep deterministic class names; parse the real stylesheet below.
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ITradeAdminOverview } = require("./admin-overview.tsx");
const { buildAdminOverviewModel, overviewContextKey, overviewActions } = require("./model.ts");
const { syntheticAdminOverviewPreviewProps: preview } = require("./preview.ts");
const render = props => renderToStaticMarkup(React.createElement(ITradeAdminOverview, props));
const clone = () => structuredClone(preview);
function hostProps() {
  const props = clone();
  props.display.provenance = "host";
  return props;
}
function bind(props) { props.display.contextKey = overviewContextKey(props.data, props.contextRevision); return props; }
function buttons(node, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => buttons(child, result)); return result; }
  if (typeof node.type === "function") return buttons(node.type(node.props), result);
  if (node.type === "button") result.push(node);
  buttons(node.props?.children, result);
  return result;
}
const noProtectedContent = html => {
  for (const text of ["已启用演示账号", "企业台账", "待审核任务", "启用演示渠道", "营销任务", "更新项目配置", "合成测试企业一", "项目管理员"]) assert.ok(!html.includes(text), text);
};

test("Admin prototype overview has four stats, five business counts and capped recent operations", () => {
  const props = hostProps();
  props.display.recentOperations = Array.from({ length: 8 }, (_, i) => ({ ...props.display.recentOperations[0], id: `log-${i}` }));
  const model = buildAdminOverviewModel(props);
  assert.equal(model.status, "ready");
  assert.equal(model.stats.length, 4);
  assert.equal(model.businessCounts.length, 5);
  assert.equal(model.recentOperations.length, 5);
  const html = render(props);
  for (const text of ["主环境概览", "业务记录", "最近操作", "数据资源与成果", "AIJ 底座能力", "账号验收口径", "30 个以内", "100 名"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("新增线索"));
});

test("real context with no supplemental values stays unconnected; permission lengths never become counts", () => {
  const props = hostProps();
  props.display = { contextKey: props.display.contextKey, provenance: "host", visibility: "project" };
  const model = buildAdminOverviewModel(props);
  assert.deepEqual(model.stats.map(item => item.value), [null, null, null, null]);
  assert.deepEqual(model.businessCounts.map(item => item.value), [null, null, null, null, null]);
  const html = render(props);
  assert.equal((html.match(/>未接入</g) ?? []).length, 9);
  assert.ok(html.includes("操作记录未接入"));
  assert.ok(!html.includes("测试数据预览"));
});

test("confirmed zero is preserved independently of null and invalid numeric values", () => {
  const props = hostProps();
  props.display.stats = { enabledAccounts: 0, enterpriseSamples: null, pendingReviews: -1, enabledChannels: NaN };
  props.display.businessCounts = { marketingTasks: 0, campaignLeads: 1.5, tradeDocuments: Infinity };
  const model = buildAdminOverviewModel(props);
  assert.deepEqual(model.stats.map(item => item.value), [0, null, null, null]);
  assert.deepEqual(model.businessCounts.map(item => item.value), [0, null, null, null, null]);
  assert.ok(render(props).includes(">0</strong>"));
});

test("restricted scope renders only authorized enterprise table and scoped actions", () => {
  const props = hostProps();
  props.display.visibility = "restricted";
  props.display.hostFilteredActions = overviewActions.map(action => ({ id: action.id }));
  props.onAction = () => {};
  const model = buildAdminOverviewModel(props);
  assert.deepEqual(model.stats, []);
  assert.deepEqual(model.businessCounts, []);
  assert.equal(model.recentOperations, null);
  assert.deepEqual(model.actions.map(action => action.id), ["governance", "workflow"]);
  const html = render(props);
  assert.ok(html.includes("当前账号访问范围"));
  assert.ok(html.includes("合成测试企业一"));
  assert.ok(html.includes("治理与业务操作"));
  assert.ok(!html.includes("主环境概览"));
  assert.ok(!html.includes("更新项目配置"));
  assert.ok(!html.includes("企业台账"));
});

test("workspace scope cannot opt into project-wide statistics", () => {
  const props = hostProps();
  props.data.currentScope.kind = "workspace";
  bind(props);
  assert.equal(buildAdminOverviewModel(props).restricted, true);
  assert.ok(!render(props).includes("主环境概览"));
});

test("missing display defaults to restricted, without manufacturing enterprise rows", () => {
  const props = hostProps();
  delete props.display;
  const html = render(props);
  assert.ok(html.includes("授权企业数据未接入"));
  assert.ok(!html.includes("家授权企业"));
  assert.ok(!html.includes("合成测试企业一"));
});

test("empty enterprises and recent operations are distinct from unconnected data", () => {
  const props = hostProps();
  props.display.recentOperations = [];
  assert.ok(render(props).includes("暂无处理记录"));
  props.display.visibility = "restricted";
  props.display.authorizedEnterpriseRows = [];
  assert.ok(render(props).includes("当前范围暂无授权企业"));
  props.display.authorizedEnterpriseRows = null;
  assert.ok(render(props).includes("授权企业数据未接入"));
});

test("loading removes stale project, identity, enterprise, metrics and operations", () => {
  const props = clone();
  props.loading = true;
  const html = render(props);
  assert.ok(html.includes('aria-busy="true"'));
  assert.ok(html.includes("正在加载"));
  noProtectedContent(html);
  assert.equal(buttons(ITradeAdminOverview(props)).length, 0);
});

for (const [code, text] of [["ACCESS_DENIED", "403"], ["HOST_UNAVAILABLE", "503"]]) {
  test(`${code} error removes stale content and preserves safe correlation ID`, () => {
    const props = clone();
    props.error = { code, message: "宿主返回的安全错误", correlationId: "error-correlation" };
    const html = render(props);
    assert.ok(html.includes(text));
    assert.ok(html.includes('role="alert"'));
    assert.ok(html.includes("error-correlation"));
    noProtectedContent(html);
    assert.equal(buttons(ITradeAdminOverview(props)).length, 0);
  });
}

test("null context or disabled/unconfigured plugin cannot retain protected content", () => {
  const props = clone();
  props.data = null;
  assert.ok(render(props).includes("项目上下文未接入"));
  noProtectedContent(render(props));
  for (const flag of ["enabled", "configured"]) {
    const unavailable = clone();
    unavailable.data.plugin[flag] = false;
    noProtectedContent(render(unavailable));
    assert.equal(buttons(ITradeAdminOverview(unavailable)).length, 0);
  }
});

test("transitions invalidate old supplemental data on project, scope, permission and identity/request revision changes", () => {
  for (const change of [
    props => { props.data.project.id = "another-project"; },
    props => { props.data.currentScope.id = "another-scope"; },
    props => { props.data.currentScope.permissions = ["new-permission-snapshot"]; },
    props => { props.contextRevision = "next-identity-or-request"; },
  ]) {
    const props = clone();
    assert.ok(render(props).includes("更新项目配置"));
    change(props);
    const model = buildAdminOverviewModel(props);
    assert.equal(model.restricted, true);
    assert.equal(model.authorizedEnterpriseRows, null);
    noProtectedContent(render(props));
  }
  const props = clone();
  props.display.visibility = "restricted";
  render(props);
  props.loading = true;
  noProtectedContent(render(props));
  props.loading = false;
  props.error = { code: "ACCESS_DENIED", message: "拒绝", correlationId: null };
  noProtectedContent(render(props));
  props.error = null;
  props.data = null;
  noProtectedContent(render(props));
});

test("synthetic preview explicitly labels every stat, business count and enterprise", () => {
  const props = clone();
  const html = render(props);
  assert.ok(html.includes("测试数据预览，不代表真实授权或统计"));
  for (const stat of buildAdminOverviewModel(props).stats) assert.ok(html.includes(`${stat.label}（测试）`));
  for (const item of buildAdminOverviewModel(props).businessCounts) assert.ok(html.includes(`${item.label}（测试）`));
  props.display.visibility = "restricted";
  assert.equal((render(props).match(/>测试企业</g) ?? []).length, 2);
  assert.ok(buildAdminOverviewModel(props).actions.every(action => action.disabledReason));
});

test("long names and injected markup are escaped; all 12 other tabs remain disabled", () => {
  const props = clone();
  const name = "很长的项目与企业名称".repeat(40) + '<img src=x onerror="alert(1)">';
  props.data.project.name = name;
  props.display.identityDisplay = name;
  props.display.authorizedEnterpriseRows[0].name = name;
  props.display.visibility = "restricted";
  const html = render(props);
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img"));
  const tabs = buttons(ITradeAdminOverview(props)).filter(button => button.props.className === "tab");
  assert.equal(tabs.length, 12);
  assert.ok(tabs.every(button => button.props.disabled && !button.props.onClick));
});

test("navigation ignores unknown/duplicate input; missing callback and host denial disable real rendered buttons", () => {
  const props = clone();
  props.display.hostFilteredActions = [{ id: "records" }, { id: "records" }, { id: "https://evil.invalid" }, { id: "audit", disabledReason: "宿主尚未接入审计页面" }];
  let calls = 0;
  let actionId;
  props.onAction = id => { calls++; actionId = id; };
  const model = buildAdminOverviewModel(props);
  assert.equal(model.actions.filter(action => action.id === "records").length, 1);
  assert.ok(!model.actions.some(action => action.id === "https://evil.invalid"));
  let tree = buttons(ITradeAdminOverview(props));
  const records = tree.find(button => button.props.children === "打开记录");
  assert.equal(records.props.disabled, false);
  records.props.onClick();
  assert.equal(calls, 1);
  assert.equal(actionId, "records");
  const audit = tree.find(button => button.props.children === "审计日志" && button.props.onClick);
  assert.equal(audit.props.disabled, true);
  audit.props.onClick(); // The handler also guards activation, even without native disabled enforcement.
  assert.equal(calls, 1);
  delete props.onAction;
  tree = buttons(ITradeAdminOverview(props));
  const noCallback = tree.find(button => button.props.children === "打开记录");
  assert.equal(noCallback.props.disabled, true);
  assert.equal(noCallback.props.title, "宿主尚未提供操作回调");
  noCallback.props.onClick();
  assert.equal(calls, 1);
});

test("new restricted snapshot removes prior project action grants", () => {
  const props = clone();
  let calls = 0;
  props.onAction = () => { calls++; };
  props.display.hostFilteredActions = [{ id: "records" }];
  assert.equal(buildAdminOverviewModel(props).actions.find(item => item.id === "records").disabledReason, null);
  props.display.visibility = "restricted";
  assert.ok(!buttons(ITradeAdminOverview(props)).some(button => button.props.children === "打开记录"));
  assert.equal(calls, 0);
});

test("real stylesheet parses, scopes selectors and applies 550px stacking / 480px local table scroll", () => {
  const css = require("postcss").parse(readFileSync(new URL("./admin-overview.module.css", import.meta.url), "utf8"));
  css.walkRules(rule => assert.ok(rule.selector.split(",").every(selector => selector.trim().startsWith(".")), rule.selector));
  const narrow = css.nodes.find(node => node.type === "atrule" && node.params === "(max-width: 550px)");
  assert.ok(narrow.nodes.some(node => node.selector === ".overviewGrid, .stats" && node.nodes.some(decl => decl.prop === "grid-template-columns" && decl.value === "minmax(0, 1fr)")));
  const mobile = css.nodes.find(node => node.type === "atrule" && node.params === "(max-width: 480px)");
  assert.ok(mobile.nodes.some(node => node.selector === ".table" && node.nodes.some(decl => decl.prop === "min-width" && decl.value === "450px")));
  assert.ok(css.nodes.some(node => node.selector === ".tableScroll" && node.nodes.some(decl => decl.prop === "overflow-x" && decl.value === "auto")));
});
