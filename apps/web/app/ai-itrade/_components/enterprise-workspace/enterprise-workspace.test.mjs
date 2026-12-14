import { renderWithHooks } from "../business-overview/test-render.mjs";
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
// Real React output; the server renderer has no CSS bundler. Parse the actual CSS below.
require.extensions[".css"] = module => {
  module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) });
};
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { EnterpriseSelector, EnterpriseWorkspace } = require("./index.ts");
const render = (props, component = EnterpriseWorkspace) => renderToStaticMarkup(React.createElement(component, props));
const ready = data => ({ loading: false, error: null, data });
const enterprise = (id, role = "user") => ({
  id, name: `合成企业${id}`, code: `TEST-${id}`, workspaceId: `workspace-${id}`, role,
  rights: { view: true, operate: false, export: false }, synthetic: true,
});
function contextFor(directory, id) {
  const selected = structuredClone(directory.enterprises.find(item => item.id === id));
  const permissions = ["workspace.context.read"];
  return {
    enterprise: selected, correlationId: `context-${id}`,
    host: {
      audience: "client", identity: structuredClone(directory.identity), project: structuredClone(directory.project),
      currentScope: { kind: "workspace", id: selected.workspaceId, name: `真实空间${id}`, role: selected.role, permissions: [...permissions] },
      permissions: [...permissions], navigationItems: [{ id: "overview", label: "工作区概览", href: "/ai-itrade", permission: permissions[0] }],
      plugin: { code: "ai-itrade", configured: true, enabled: true, installation: "enabled" }, correlationId: `host-${id}`,
    },
    records: ["own", "assigned"].map(access => ({ id: `${id}-${access}`, enterpriseId: id, kind: "归属验证样例",
      title: `RECORD-${id}-${access}`, sourceRef: `synthetic://C1/${id}/${access}`, synthetic: true, access })),
  };
}
function fixture() {
  const directory = { project: { id: "project-1", name: "合成项目" }, identity: { id: "member-1", displayName: "合成会员" },
    homeEnterpriseId: "A", enterprises: [enterprise("A"), enterprise("B", "admin")], correlationId: "directory-1" };
  return { directory: ready(directory), context: ready(contextFor(directory, "A")), selectedEnterpriseId: "A" };
}
function elements(node, type, result = []) {
  if (!node || typeof node !== "object") return result;
  if (Array.isArray(node)) { node.forEach(child => elements(child, type, result)); return result; }
  if (typeof node.type === "function") return elements(renderWithHooks(node.type, node.props), type, result);
  if (node.type === type) result.push(node);
  elements(node.props?.children, type, result);
  return result;
}
const select = props => elements(renderWithHooks(EnterpriseSelector, props), "select")[0];
const noRecords = html => {
  assert.ok(!html.includes("RECORD-"), html);
  assert.ok(!html.includes("synthetic://C1"), html);
  assert.ok(!html.includes("当前企业与授权范围"), html);
};
const error = code => ({ code, message: "DO-NOT-RENDER-RAW-ERROR", correlationId: "safe-correlation" });

test("React renders explicit enterprise, role, read-only rights, own/assigned records and per-row synthetic sources", () => {
  const html = render(fixture());
  for (const text of ["合成企业A", "合成项目", "合成会员", "普通用户", "本人及明确分派", "可查看 · 工作台只读", "无操作权限", "无导出权限", "本人记录", "明确分派给本人", "synthetic://C1/A/own"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("合成测试企业"));
  assert.equal((html.match(/>合成测试记录</g) ?? []).length, 0);
  assert.ok(!html.includes("RECORD-B"));
  assert.ok(!html.includes("新增线索"));
  assert.ok(!html.includes("经营指标"));
  const buttons = elements(renderWithHooks(EnterpriseWorkspace, fixture()), "button");
  assert.equal(buttons.length, 2);
  assert.ok(buttons.every(button => button.props.disabled && !button.props.onClick));
});

test("native labeled selector renders only view-authorized directory entries", () => {
  const props = fixture();
  props.directory.data.enterprises.push({ ...enterprise("HIDDEN"), rights: { view: false, operate: true, export: true } });
  const html = render(props, EnterpriseSelector);
  assert.ok(html.includes("<label"));
  assert.ok(html.includes("<select"));
  assert.ok(html.includes('value="A" selected=""'));
  assert.ok(html.includes("合成企业B"));
  assert.ok(!html.includes("（合成测试企业）"));
  assert.ok(!html.includes("HIDDEN"));
});

test("controlled select emits one allowed ID, preserves old props, then waits for the matching context", () => {
  const props = fixture();
  const calls = [];
  props.onSelect = id => calls.push(id);
  select(props).props.onChange({ currentTarget: { value: "B" } });
  assert.deepEqual(calls, ["B"]);
  assert.equal(select(props).props.value, "A");
  assert.ok(render(props).includes("RECORD-A-own"));
  props.selectedEnterpriseId = "B";
  noRecords(render(props));
  assert.equal(select(props).props.value, "B");
  props.context = ready(contextFor(props.directory.data, "B"));
  assert.ok(render(props).includes("RECORD-B-own"));
  assert.ok(!render(props).includes("RECORD-A"));
  assert.deepEqual(calls, ["B"]);
});

test("same value, empty value, unknown ID and hidden directory entry cannot invoke selection", () => {
  const props = fixture();
  const calls = [];
  props.onSelect = id => calls.push(id);
  props.directory.data.enterprises.push({ ...enterprise("NO-VIEW"), rights: { view: false, operate: false, export: false } });
  for (const value of ["A", "", "FORGED", "NO-VIEW"]) select(props).props.onChange({ currentTarget: { value } });
  assert.deepEqual(calls, []);
});

test("no onSelect disables the actual select and guards even directly invoked events", () => {
  const props = fixture();
  const control = select(props);
  assert.equal(control.props.disabled, true);
  assert.ok(control.props.title.includes("尚未提供"));
  assert.doesNotThrow(() => control.props.onChange({ currentTarget: { value: "B" } }));
  assert.ok(render(props, EnterpriseSelector).includes("企业切换尚未接入"));
});

test("null selection and missing home never select the first enterprise or call the host", () => {
  const props = fixture();
  let calls = 0;
  props.onSelect = () => { calls++; };
  props.selectedEnterpriseId = null;
  assert.equal(select(props).props.value, "");
  assert.ok(render(props, EnterpriseSelector).includes('value="" disabled="" selected=""'));
  assert.ok(render(props).includes("请选择当前企业"));
  noRecords(render(props));
  props.directory.data.homeEnterpriseId = null;
  assert.ok(render(props).includes("所属企业尚未确认"));
  assert.equal(elements(renderWithHooks(EnterpriseSelector, props), "select").length, 0);
  assert.equal(calls, 0);
});

test("empty directory and all view rights removed clear retained records", () => {
  for (const change of [p => { p.directory.data.enterprises = []; p.directory.data.homeEnterpriseId = null; },
    p => { p.directory.data.enterprises.forEach(item => { item.rights.view = false; }); }]) {
    const props = fixture();
    change(props);
    assert.ok(render(props).includes("暂无已授权企业"));
    noRecords(render(props));
    assert.equal(elements(renderWithHooks(EnterpriseSelector, props), "select").length, 0);
  }
});

for (const target of ["directory", "context"]) {
  test(`${target} loading with retained data never renders stale records`, () => {
    const props = fixture();
    props[target].loading = true;
    assert.ok(render(props).includes('aria-busy="true"'));
    noRecords(render(props));
    if (target === "directory") assert.ok(!render(props, EnterpriseSelector).includes("合成企业"));
  });
  for (const [code, status] of [["ACCESS_DENIED", "403"], ["HOST_UNAVAILABLE", "503"], ["SESSION_REQUIRED", "401"], ["PLUGIN_UNAVAILABLE", "404"]]) {
    test(`${target} ${status} with retained data hides every record and raw error`, () => {
      const props = fixture();
      props[target].error = error(code);
      const html = render(props);
      noRecords(html);
      assert.ok(html.includes(status));
      assert.ok(html.includes('role="alert"'));
      assert.ok(html.includes("safe-correlation"));
      assert.ok(!html.includes("DO-NOT-RENDER"));
    });
  }
}

test("null load-state data clears records without inventing an enterprise", () => {
  for (const target of ["directory", "context"]) {
    const props = fixture();
    props[target].data = null;
    noRecords(render(props));
    assert.ok(render(props).includes("尚未载入"));
  }
});

test("unknown error codes use a safe unavailable notice instead of raw server text", () => {
  for (const code of ["toString", "__proto__", "FUTURE_BACKEND_FAILURE"]) {
    const props = fixture();
    props.context.error = error(code);
    const html = render(props);
    assert.ok(html.includes("503"));
    assert.ok(!html.includes("DO-NOT-RENDER"));
    noRecords(html);
  }
});

for (const [label, change] of [
  ["identity ID", p => { p.context.data.host.identity.id = "next-account"; }],
  ["identity name", p => { p.directory.data.identity.displayName = "next-account-name"; }],
  ["project ID", p => { p.context.data.host.project.id = "next-project"; }],
  ["project name", p => { p.directory.data.project.name = "next-project-name"; }],
]) {
  test(`${label} mismatch hides the directory choices and all context data`, () => {
    const props = fixture();
    change(props);
    noRecords(render(props));
    assert.ok(!render(props).includes("合成会员"));
    assert.equal(elements(renderWithHooks(EnterpriseSelector, props), "option").length, 0);
    // Retained identity data is still compared while the other request is pending or rejected.
    props.context.loading = true;
    assert.equal(elements(renderWithHooks(EnterpriseSelector, props), "option").length, 0);
  });
}

test("unknown selection never falls back, while a valid changed selection awaits its own context", () => {
  const props = fixture();
  props.onSelect = () => {};
  props.selectedEnterpriseId = "FORGED";
  noRecords(render(props));
  assert.equal(select(props).props.value, "");
  props.selectedEnterpriseId = "B";
  noRecords(render(props));
  assert.equal(select(props).props.value, "B");
});

test("enterprise snapshot mismatches remove old records, including changed rights and Workspace mapping", () => {
  for (const change of [e => { e.workspaceId = "forged-workspace"; }, e => { e.name = "old-name"; },
    e => { e.code = "old-code"; }, e => { e.role = "admin"; }, e => { e.synthetic = false; },
    e => { e.rights.operate = true; }, e => { e.rights.view = false; }, e => { e.rights.export = true; }]) {
    const props = fixture();
    change(props.context.data.enterprise);
    noRecords(render(props));
  }
});

test("invalid host audience, Workspace, plugin or read permission cannot render records", () => {
  for (const change of [h => { h.audience = "admin"; }, h => { h.currentScope.kind = "project"; },
    h => { h.currentScope.id = "wrong-workspace"; }, h => { h.plugin.enabled = false; },
    h => { h.plugin.configured = false; }, h => { h.permissions = []; }, h => { h.currentScope.permissions = []; }]) {
    const props = fixture();
    change(props.context.data.host);
    noRecords(render(props));
  }
});

test("duplicate directory IDs/Workspace mappings or invalid home mapping are not resolved by first match", () => {
  for (const change of [d => { d.enterprises[1].id = "A"; }, d => { d.enterprises[1].workspaceId = "workspace-A"; },
    d => { d.homeEnterpriseId = "missing-home"; }, d => { d.enterprises[1].role = "unknown-role"; }]) {
    const props = fixture();
    change(props.directory.data);
    noRecords(render(props));
    assert.equal(elements(renderWithHooks(EnterpriseSelector, props), "select").length, 0);
  }
});

test("a cross-enterprise or contradictory record snapshot is rejected as a whole", () => {
  for (const change of [r => { r[1].enterpriseId = "B"; }, r => { r[1].id = r[0].id; }, r => { r[1].access = "unknown"; }]) {
    const props = fixture();
    change(props.context.data.records);
    noRecords(render(props));
  }
});

test("admin and operator roles never infer operate/export rights", () => {
  for (const role of ["admin", "operator"]) {
    const props = fixture();
    props.directory.data.enterprises[0].role = role;
    props.context = ready(contextFor(props.directory.data, "A"));
    const html = render(props);
    assert.ok(html.includes(role === "admin" ? "项目管理员" : "运营人员"));
    assert.ok(html.includes("无操作权限"));
    assert.ok(html.includes("无导出权限"));
    assert.ok(html.includes("当前企业已授权的记录"));
  }
});

test("future explicit operate/export rights require matching permissions and still keep unimplemented actions disabled", () => {
  const props = fixture();
  props.directory.data.enterprises[0].rights.operate = true;
  props.directory.data.enterprises[0].rights.export = true;
  props.context = ready(contextFor(props.directory.data, "A"));
  noRecords(render(props));
  const permissions = ["workspace.context.read", "plugin.ai-itrade.enterprise.operate", "plugin.ai-itrade.enterprise.export"];
  props.context.data.host.permissions = [...permissions];
  props.context.data.host.currentScope.permissions = [...permissions];
  const html = render(props);
  assert.ok(html.includes("已获操作授权 · 功能未接入"));
  assert.ok(html.includes("已获导出授权 · 功能未接入"));
  assert.ok(elements(renderWithHooks(EnterpriseWorkspace, props), "button").every(button => button.props.disabled && !button.props.onClick));
});

test("empty records do not create zero business metrics or manufactured examples", () => {
  const props = fixture();
  props.context.data.records = [];
  const html = render(props);
  assert.ok(html.includes("当前企业暂无可查看记录"));
  assert.ok(!html.includes("RECORD-"));
  assert.ok(!html.includes("合成测试记录"));
});

test("non-synthetic enterprises and rows do not acquire a synthetic badge", () => {
  const props = fixture();
  props.directory.data.enterprises.forEach(item => { item.synthetic = false; });
  props.context = ready(contextFor(props.directory.data, "A"));
  props.context.data.records.forEach(record => { record.synthetic = false; });
  assert.ok(!render(props).includes("合成测试"));
  assert.ok(!render(props, EnterpriseSelector).includes("合成测试"));
});

test("long names, record titles and sources remain text escaped in the actual React output", () => {
  const props = fixture();
  const long = "LongEnterprise名称".repeat(80) + '<img src=x onerror="alert(1)">';
  props.directory.data.project.name = long;
  props.directory.data.identity.displayName = long;
  props.directory.data.enterprises[0].name = long;
  props.context = ready(contextFor(props.directory.data, "A"));
  props.context.data.records[0].title = long;
  props.context.data.records[0].sourceRef = "javascript:alert(1)";
  const html = render(props);
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("来源：javascript:alert(1)"));
  assert.equal(elements(renderWithHooks(EnterpriseWorkspace, props), "a").length, 0);
  assert.ok(render(props, EnterpriseSelector).includes("&lt;img"));
});

test("retry is a single controlled event and absent callbacks leave a disabled, explained button", () => {
  const props = fixture();
  props.context.error = error("HOST_UNAVAILABLE");
  let calls = 0;
  props.onRetry = () => { calls++; };
  elements(renderWithHooks(EnterpriseWorkspace, props), "button")[0].props.onClick();
  assert.equal(calls, 1);
  delete props.onRetry;
  const button = elements(renderWithHooks(EnterpriseWorkspace, props), "button")[0];
  assert.equal(button.props.disabled, true);
  assert.equal(button.props.onClick, undefined);
  assert.ok(button.props.title.includes("尚未提供"));
});

test("rapid selection, rejection and account changes never retain a prior enterprise's records", () => {
  const props = fixture();
  assert.ok(render(props).includes("RECORD-A"));
  props.selectedEnterpriseId = "B";
  noRecords(render(props));
  props.context.loading = true;
  noRecords(render(props));
  props.context.loading = false;
  props.context.error = error("ACCESS_DENIED");
  noRecords(render(props));
  props.context = ready(contextFor(props.directory.data, "B"));
  assert.ok(render(props).includes("RECORD-B"));
  props.directory.data.identity.id = "member-2";
  noRecords(render(props));
  props.directory.loading = true;
  noRecords(render(props));
  props.directory.loading = false;
  props.context = ready(contextFor(props.directory.data, "B"));
  assert.ok(render(props).includes("RECORD-B"));
  assert.ok(!render(props).includes("RECORD-A"));
});

test("real CSS parses, remains locally scoped, overrides host section/dl styles and stacks narrow screens", () => {
  const css = require("postcss").parse(readFileSync(new URL("./enterprise-workspace.module.css", import.meta.url), "utf8"));
  css.walkRules(rule => assert.ok(rule.selector.split(",").every(selector => selector.trim().startsWith(".") && !selector.includes(":global")), rule.selector));
  const rule = selector => css.nodes.find(node => node.type === "rule" && node.selector === selector);
  const declaration = (node, prop) => node.nodes.find(decl => decl.prop === prop)?.value;
  assert.equal(declaration(rule(".workspace .card"), "margin"), "0");
  assert.equal(declaration(rule(".workspace .card"), "border"), "1px solid var(--ew-line)");
  assert.equal(declaration(rule(".workspace .facts"), "grid-template-columns"), "repeat(2, minmax(0, 1fr))");
  assert.equal(declaration(rule(".workspace .facts dd"), "margin"), "0");
  assert.equal(declaration(rule(".selector select"), "min-width"), "0");
  assert.equal(declaration(rule(".selector select"), "max-width"), "100%");
  const mobile = css.nodes.find(node => node.type === "atrule" && node.params === "(max-width: 540px)");
  assert.ok(mobile.nodes.some(node => node.selector === ".workspace .facts" && declaration(node, "grid-template-columns") === "minmax(0, 1fr)"));
  assert.ok(mobile.nodes.some(node => node.selector === ".selector select" && declaration(node, "font-size") === "16px"));
});
