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
const { authorizedFoundationLinks } = require("../../../admin/plugins/ai-itrade/foundation-links.ts");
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
  for (const text of ["已启用演示账号", "企业台账", "待审核任务", "启用演示渠道", "营销任务", "更新项目配置", "入驻企业一", "项目管理员"]) assert.ok(!html.includes(text), text);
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
  assert.ok(html.includes("入驻企业一"));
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
  assert.ok(!html.includes("入驻企业一"));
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
  assert.ok(html.includes("预览数据，不代表真实授权或统计"));
  assert.ok(!html.includes("测试"));
  assert.ok(!html.includes("合成"));
  for (const stat of buildAdminOverviewModel(props).stats) assert.ok(html.includes(stat.label));
  for (const item of buildAdminOverviewModel(props).businessCounts) assert.ok(html.includes(item.label));
  props.display.visibility = "restricted";
  assert.equal((render(props).match(/>入驻企业</g) ?? []).length, 2);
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

function fullRestrictedProps() {
  const props = hostProps();
  props.layout = "full";
  props.display.visibility = "restricted";
  return props;
}

const actionButton = (props, label) => buttons(ITradeAdminOverview(props)).find(button => button.props.children === label && button.props.onClick);

test("restricted full keeps protected values out of both model and DOM while preserving the complete layout and scope table", () => {
  const props = fullRestrictedProps();
  props.display.stats = { enabledAccounts: 87654321, enterpriseSamples: 87654322, pendingReviews: 87654323, enabledChannels: 87654324 };
  props.display.businessCounts = { marketingTasks: 87654325, campaignLeads: 87654326, tradeDocuments: 87654327, analysisRuns: 87654328, channelEvents: 87654329 };
  props.display.recentOperations = [{ id: "PRIVATE-LOG", event: "PRIVATE-EVENT", actor: "PRIVATE-ACTOR", occurredAtLabel: "PRIVATE-TIME", status: "PRIVATE-STATUS", tone: "success" }];
  const model = buildAdminOverviewModel(props);
  assert.equal(model.restricted, true);
  assert.equal(props.display.visibility, "restricted");
  assert.deepEqual(model.stats, []);
  assert.deepEqual(model.businessCounts, []);
  assert.equal(model.recentOperations, null);
  const html = render(props);
  for (const marker of [...Object.values(props.display.stats), ...Object.values(props.display.businessCounts), "PRIVATE-LOG", "PRIVATE-EVENT", "PRIVATE-ACTOR", "PRIVATE-TIME", "PRIVATE-STATUS"]) {
    assert.ok(!JSON.stringify(model).includes(String(marker)), `model: ${marker}`);
    assert.ok(!html.includes(String(marker)), `DOM: ${marker}`);
  }
  for (const text of ["主环境概览", "业务记录", "最近操作", "数据资源与成果", "AIJ 底座能力", "当前账号访问范围", "授权企业", "入驻企业一", "受限访问范围"]) assert.ok(html.includes(text), text);
  assert.equal((html.match(/class="stat"/g) ?? []).length, 4);
  assert.equal((html.match(/<dt>/g) ?? []).length, 5);
  assert.equal((html.match(/>未接入</g) ?? []).length, 9);
  assert.ok(html.includes("操作记录未接入"));
  assert.ok(!html.includes(">0</"));
});

test("full does not grant business actions even when the host supplies all action IDs", () => {
  const props = fullRestrictedProps();
  const calls = [];
  props.onAction = id => calls.push(id);
  props.display.hostFilteredActions = overviewActions.map(({ id }) => ({ id }));
  const denied = overviewActions.filter(action => action.group !== "foundation" && !action.restricted);
  for (const action of denied) {
    const button = actionButton(props, action.label);
    assert.equal(button.props.disabled, true, action.id);
    button.props.onClick();
  }
  assert.deepEqual(calls, []);
  // Existing scoped actions still require their own host grant.
  actionButton(props, "数据治理").props.onClick();
  actionButton(props, "业务审核").props.onClick();
  assert.deepEqual(calls, ["governance", "workflow"]);
});

test("each explicitly granted foundation action invokes only its fixed ID exactly once", () => {
  for (const action of overviewActions.filter(action => action.group === "foundation")) {
    const props = fullRestrictedProps();
    const calls = [];
    props.onAction = id => calls.push(id);
    props.display.hostFilteredActions = [{ id: action.id }];
    const enabled = buttons(ITradeAdminOverview(props)).filter(button => button.props.onClick && !button.props.disabled);
    assert.equal(enabled.length, 1, action.id);
    assert.equal(enabled[0].props.children, action.label);
    enabled[0].props.onClick();
    assert.deepEqual(calls, [action.id]);
    assert.equal(buildAdminOverviewModel(props).restricted, true);
    assert.deepEqual(buildAdminOverviewModel(props).stats, []);
  }
});

test("new foundation actions have fixed labels and no grant or missing callback fails closed", () => {
  const expected = { "base-clients": "客户账号", "base-dictionaries": "数据字典", "base-configuration": "系统配置" };
  for (const [id, label] of Object.entries(expected)) {
    const props = fullRestrictedProps();
    let calls = 0;
    props.onAction = () => { calls++; };
    const ungranted = actionButton(props, label);
    assert.equal(ungranted.props.disabled, true);
    ungranted.props.onClick();
    props.display.hostFilteredActions = [{ id, label: "注入标签", href: "https://evil.invalid" }];
    delete props.onAction;
    const noCallback = actionButton(props, label);
    assert.equal(noCallback.props.disabled, true);
    assert.equal(noCallback.props.title, "宿主尚未提供操作回调");
    noCallback.props.onClick();
    assert.equal(calls, 0);
    assert.ok(!render(props).includes("注入标签"));
    assert.ok(!render(props).includes("evil.invalid"));
  }
});

test("full invalidates foundation grants, identity and enterprise data on stale or missing context", () => {
  for (const invalidate of [
    props => { props.contextRevision = "new-identity"; },
    props => { props.contextRevision = ""; },
    props => { props.data.project.id = "new-project"; },
    props => { props.data.currentScope.id = "new-scope"; },
    props => { props.data.currentScope.permissions = ["changed"]; },
    props => { props.display.contextKey = "stale"; },
    props => { props.display = null; },
  ]) {
    const props = fullRestrictedProps();
    let calls = 0;
    props.onAction = () => { calls++; };
    props.display.hostFilteredActions = [{ id: "base-clients" }];
    const previouslyEnabled = actionButton(props, "客户账号");
    assert.equal(previouslyEnabled.props.disabled, false);
    invalidate(props);
    // Even a retained handler rechecks the current supplied snapshot.
    previouslyEnabled.props.onClick();
    assert.equal(calls, 0);
    assert.ok(buildAdminOverviewModel(props).actions.every(action => action.disabledReason));
    assert.equal(buildAdminOverviewModel(props).authorizedEnterpriseRows, null);
    assert.ok(render(props).includes("主环境概览"));
    assert.ok(render(props).includes("授权企业数据未接入"));
    assert.ok(!render(props).includes("入驻企业一"));
    assert.ok(!render(props).includes("项目管理员"));
  }
});

test("unknown and duplicate foundation grants collapse safely; duplicate denial wins in either order", () => {
  for (const grants of [
    [{ id: "base-clients", disabledReason: "服务端拒绝" }, { id: "base-clients" }],
    [{ id: "base-clients" }, { id: "base-clients", disabledReason: "服务端拒绝" }],
  ]) {
    const props = fullRestrictedProps();
    props.display.hostFilteredActions = [...grants, { id: "__proto__" }, { id: "unknown" }];
    let calls = 0;
    props.onAction = () => { calls++; };
    const model = buildAdminOverviewModel(props);
    assert.equal(model.actions.filter(action => action.id === "base-clients").length, 1);
    assert.ok(!model.actions.some(action => ["unknown", "__proto__"].includes(action.id)));
    const button = actionButton(props, "客户账号");
    assert.equal(button.props.disabled, true);
    assert.equal(button.props.title, "服务端拒绝");
    button.props.onClick();
    assert.equal(calls, 0);
  }
  const props = fullRestrictedProps();
  const calls = [];
  props.onAction = id => calls.push(id);
  props.display.hostFilteredActions = [{ id: "base-clients" }, { id: "base-clients" }];
  const matching = buttons(ITradeAdminOverview(props)).filter(button => button.props.children === "客户账号");
  assert.equal(matching.length, 1);
  matching[0].props.onClick();
  assert.deepEqual(calls, ["base-clients"]);
});

test("layout defaults to auto and neither root role nor workspace scope grants project data", () => {
  const props = fullRestrictedProps();
  props.data.currentScope.role = "root";
  delete props.layout;
  const automatic = render(props);
  props.layout = "auto";
  assert.equal(render(props), automatic);
  assert.ok(!automatic.includes("主环境概览"));
  assert.ok(!automatic.includes("客户账号"));
  props.layout = "full";
  props.data.currentScope.kind = "workspace";
  props.display.visibility = "project";
  bind(props);
  assert.equal(buildAdminOverviewModel(props).restricted, true);
  assert.deepEqual(buildAdminOverviewModel(props).stats, []);
  assert.ok(!render(props).includes("更新项目配置"));
});

test("full authorized project preserves true zero, null and authorized enterprise rows together", () => {
  const props = hostProps();
  props.layout = "full";
  props.display.stats = { enabledAccounts: 0, enterpriseSamples: null };
  props.display.businessCounts = { marketingTasks: 0, campaignLeads: null };
  const html = render(props);
  assert.equal(buildAdminOverviewModel(props).restricted, false);
  assert.ok(html.includes(">0</strong>"));
  assert.ok(html.includes(">0</dd>"));
  assert.equal((html.match(/>未接入</g) ?? []).length, 7);
  assert.ok(html.includes("主环境概览"));
  assert.ok(html.includes("当前账号访问范围"));
  assert.ok(html.includes("入驻企业一"));
});

test("full loading, error, unavailable plugin and missing data clear every panel and retained action", () => {
  for (const invalidate of [
    props => { props.loading = true; },
    props => { props.error = { code: "ACCESS_DENIED", message: "拒绝", correlationId: null }; },
    props => { props.data.plugin.enabled = false; },
    props => { props.data.plugin.configured = false; },
    props => { props.data = null; },
  ]) {
    const props = fullRestrictedProps();
    let calls = 0;
    props.onAction = () => { calls++; };
    props.display.hostFilteredActions = [{ id: "base-clients" }];
    const previous = actionButton(props, "客户账号");
    invalidate(props);
    previous.props.onClick();
    assert.equal(calls, 0);
    assert.equal(buttons(ITradeAdminOverview(props)).length, 0);
    noProtectedContent(render(props));
    assert.ok(!render(props).includes("主环境概览"));
  }
});

test("full synthetic preview remains explicitly labelled and all other twelve columns stay disabled", () => {
  const props = clone();
  props.layout = "full";
  props.display.visibility = "restricted";
  const html = render(props);
  assert.ok(html.includes("预览数据，不代表真实授权或统计"));
  assert.ok(html.includes("已启用演示账号"));
  assert.ok(!html.includes("已启用演示账号（测试）"));
  assert.ok(html.includes("营销任务"));
  assert.ok(!html.includes("营销任务（测试）"));
  const tabs = buttons(ITradeAdminOverview(props)).filter(button => button.props.className === "tab");
  assert.equal(tabs.length, 12);
  assert.ok(tabs.every(button => button.props.disabled && !button.props.onClick));
  assert.ok(buildAdminOverviewModel(props).actions.every(action => action.disabledReason));
});

test("unresolved business authorization stays closed without claiming every administrator is restricted", () => {
  const props = fullRestrictedProps();
  props.display.visibility = "unresolved";
  const model = buildAdminOverviewModel(props);
  assert.equal(model.restricted, true);
  assert.equal(model.authorizationPending, true);
  assert.deepEqual(model.stats, []);
  assert.equal(model.recentOperations, null);
  const html = render(props);
  assert.ok(html.includes("业务数据授权待接入"));
  assert.ok(html.includes("不据此推断当前管理员的企业范围"));
  assert.ok(!html.includes("受限访问范围"));
});

test("real host foundation links require matching backend menu and permission, reject arbitrary URLs and revoked grants", () => {
  const menu = { path: null, children: [{ path: "/auth/clients", children: [] }, { path: "https://outside.test/auth/roles", children: [] }] };
  assert.deepEqual(authorizedFoundationLinks([menu], []), []);
  assert.deepEqual(authorizedFoundationLinks([], ["admin.client.read"]), []);
  assert.deepEqual(authorizedFoundationLinks([menu], ["admin.client.read"]).map(x => x.id), ["base-clients"]);
  assert.deepEqual(authorizedFoundationLinks([menu], ["admin.role.manage"]), []);
  assert.deepEqual(authorizedFoundationLinks([menu], ["admin.client.manage"]), []);
  assert.deepEqual(authorizedFoundationLinks([{ path: "/auth/files", children: [] }], ["admin.file.read"]).map(x => x.id), ["base-files"]);
  menu.children.push(menu);
  assert.equal(authorizedFoundationLinks([menu], ["admin.client.read"]).length, 1);
});
