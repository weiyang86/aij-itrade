import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ transpileOnly: true, skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", jsx: "react-jsx", target: "ES2020", esModuleInterop: true } });
// Real React and real Next Link execute; only the unbundled CSS import needs a name map.
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) }; };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ITradeAdminFrame } = require("./index.ts");
const { prepareShellMenus, shellMenuTrail, isShellMenuPath } = require("./menu-tree.ts");
const { bindShellDrawer } = require("./drawer.ts");
const { ITradePluginWorkspace } = require("../itrade-admin-workspace.tsx");
const leaf = (id, path, title = id) => ({ id, title, path, children: [] });
const group = (id, children) => ({ id, title: id, path: null, children });
const menus = () => [group("授权分组", [group("当前分组", [leaf("当前页", "/authorized/current")]),
  group("其他分组", [leaf("其他页", "/authorized/other")])])];
const render = changes => {
  const { children = "宿主内容", ...props } = changes ?? {};
  return renderToStaticMarkup(React.createElement(ITradeAdminFrame, {
    menus: menus(), pathname: "/authorized/current", identityLabel: "合成身份", onLogout() {}, ...props,
  }, children));
};

test("actual React/Next Link renders only host entries, nested current item and breadcrumb", () => {
  const html = render();
  assert.match(html, /宿主内容/);
  assert.match(html, /aria-label="面包屑" title="管理工作台 \/ 授权分组 \/ 当前分组 \/ 当前页"/);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.equal((html.match(/href="\/authorized\/current"/g) ?? []).length, 1);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /aria-expanded="false"/);
  for (const absent of ["/admin", "/auth/roles", "/auth/admin-users", "menus/resolve", "menus/catalog"]) assert.ok(!html.includes(absent), absent);
});

test("plugin business links appear once inside its workspace, with one sidebar entry and unchanged admission input", () => {
  const tree = [leaf("plugin", "/admin/plugins/ai-itrade", "AI-iTrade"), leaf("marketing", "/admin/plugins/ai-itrade/records/marketing"), leaf("roles", "/auth/roles")];
  const before = structuredClone(tree);
  const frame = render({ menus: tree, pathname: "/admin/plugins/ai-itrade/records/marketing" });
  assert.ok(!frame.includes('href="/admin/plugins/ai-itrade/records/marketing"'));
  assert.equal((frame.match(/href="\/admin\/plugins\/ai-itrade"/g) ?? []).length, 1);
  assert.match(frame, /aria-current="page"/);
  const body = renderToStaticMarkup(React.createElement(ITradePluginWorkspace, { menus: tree, pathname: "/admin/plugins/ai-itrade/records/marketing", identityLabel: "有权账号" }));
  assert.match(body, /href="\/admin\/plugins\/ai-itrade\/records\/marketing"/);
  assert.deepEqual(tree, before);
  assert.ok(!render({ menus: [tree[1]], pathname: tree[1].path }).includes('href="/admin/plugins/ai-itrade"'), "no synthetic permission to the root");
});

test("empty menus and empty directories render no fake links or empty group controls", () => {
  const html = render({ menus: [group("空目录", []), group("嵌套空目录", [group("空子目录", [])])] });
  assert.match(html, /暂无获准菜单/);
  assert.ok(!html.includes("空目录"));
  assert.ok(!html.includes('href="/'));
  assert.match(html, /宿主内容/); // The frame never decides access to host children.
});

test("host identity, menus, children and logout state are taken from each supplied snapshot", () => {
  const ready = render();
  const clearing = render({ menus: [], identityLabel: undefined, children: "宿主加载中", logoutDisabled: true });
  assert.match(ready, /合成身份/);
  for (const text of ["合成身份", "当前页", "宿主内容"]) assert.ok(!clearing.includes(text));
  assert.match(clearing, /宿主加载中/);
  assert.match(clearing, /disabled=""[^>]*>退出登录/);
  assert.match(render({ logoutPending: true }), /disabled="" aria-busy="true"[^>]*>正在退出…/);
});

test("query/fragment/trailing slash still select one matching menu; duplicate paths do not duplicate current", () => {
  const tree = [group("组", [leaf("first", "/authorized/current?tab=1"), leaf("second", "/authorized/current")])];
  assert.deepEqual(shellMenuTrail(prepareShellMenus(tree), "/authorized/current/#hash").map(node => node.id), ["组", "first"]);
  assert.equal((render({ menus: tree, pathname: "/authorized/current/" }).match(/aria-current="page"/g) ?? []).length, 1);
  assert.deepEqual(shellMenuTrail(prepareShellMenus(tree), "/authorized/currently"), []);
});

test("unsafe paths, duplicate IDs, malformed nodes and cycles cannot enter rendered links", () => {
  const paths = ["javascript:alert(1)", "https://example.invalid", "//example.invalid", "/\\example.invalid", "/bad\npath", "/%2f%2fexternal", "/%5cpath", "/bad%00path", ""];
  for (const path of paths) assert.equal(isShellMenuPath(path), false, path);
  const cycle = group("cycle", []); cycle.children.push(cycle);
  const tree = [...paths.map((path, i) => leaf(`bad-${i}`, path)), leaf("one", "/only"), leaf("one", "/duplicate"),
    { ...leaf("blank", "/blank"), title: " " }, null, { id: "malformed" }, cycle];
  assert.deepEqual(prepareShellMenus(tree), [leaf("one", "/only")]);
  const html = render({ menus: tree });
  assert.match(html, /href="\/only"/);
  assert.ok(!html.includes("example.invalid"));
  assert.ok(!html.includes("/duplicate"));
});

test("tree normalization does not mutate input and preserves host order and stable IDs", () => {
  const original = menus();
  const snapshot = structuredClone(original);
  assert.deepEqual(prepareShellMenus(original), snapshot);
  assert.deepEqual(original, snapshot);
  const reordered = prepareShellMenus([original[0].children[1], original[0].children[0]]);
  assert.deepEqual(reordered.map(node => node.id), ["其他分组", "当前分组"]);
  let deep = leaf("end", "/end");
  for (let i = 0; i < 40; i++) deep = group(`depth-${i}`, [deep]);
  assert.deepEqual(prepareShellMenus([deep]), []);
});

test("host titles/identity/footer are escaped and unknown routes have no invented breadcrumb links", () => {
  const attack = '<img src=x onerror="alert(1)">';
  const html = render({ menus: [leaf("long", "/safe", attack.repeat(10))], pathname: "/unknown", identityLabel: attack, footerNote: attack, sectionTitle: "宿主区域" });
  assert.ok(!html.includes("<img"));
  assert.match(html, /&lt;img/);
  assert.match(html, /aria-label="面包屑" title="宿主区域"/);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 0);
});

// Native EventTarget exercises the production drawer binding, with a small focus/layout
// model. These are controller tests; real DOM and keyboard checks use browser-fixture.jsx.
function drawerHarness({ narrow = true, current = true } = {}) {
  const document = new EventTarget();
  document.body = { style: { overflow: "clip" } };
  document.activeElement = null;
  const media = new EventTarget(); media.matches = narrow;
  const control = (name, visible = true) => ({ name, closest: () => null, getClientRects: () => visible ? [{}] : [],
    getAttribute: key => key === "aria-current" && name === "current" ? "page" : null,
    focus() { document.activeElement = this; } });
  const first = control("first"), active = control("current", current), last = control("last"), hidden = control("hidden", false);
  const sidebar = { querySelectorAll: () => [first, active, hidden, last], contains: value => [first, active, hidden, last, sidebar].includes(value), focus() { document.activeElement = sidebar; } };
  const closes = [];
  const saved = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { matchMedia: () => media }; globalThis.document = document;
  const dispose = bindShellDrawer({ sidebar, close: restore => closes.push(restore) });
  function key(key, shiftKey = false) { const event = new Event("keydown", { cancelable: true }); Object.assign(event, { key, shiftKey }); document.dispatchEvent(event); return event; }
  return { document, media, first, active, last, sidebar, closes, key,
    dispose() { dispose(); if (saved.window === undefined) delete globalThis.window; else globalThis.window = saved.window;
      if (saved.document === undefined) delete globalThis.document; else globalThis.document = saved.document; } };
}

test("drawer focuses current visible item, wraps Tab/Shift+Tab and recovers escaped focus", () => {
  const h = drawerHarness();
  try {
    assert.equal(h.document.activeElement, h.active); assert.equal(h.document.body.style.overflow, "hidden");
    h.last.focus(); assert.equal(h.key("Tab").defaultPrevented, true); assert.equal(h.document.activeElement, h.first);
    assert.equal(h.key("Tab", true).defaultPrevented, true); assert.equal(h.document.activeElement, h.last);
    h.document.activeElement = {}; h.key("Tab"); assert.equal(h.document.activeElement, h.first);
    assert.equal(h.key("Escape").defaultPrevented, true); assert.deepEqual(h.closes, [true]);
  } finally { h.dispose(); }
  assert.equal(h.document.body.style.overflow, "clip");
  h.key("Escape"); assert.deepEqual(h.closes, [true]);
});

test("collapsed current item never receives focus; desktop resize closes without locking body", () => {
  const h = drawerHarness({ current: false });
  try {
    assert.equal(h.document.activeElement, h.first);
    h.media.matches = false; h.media.dispatchEvent(new Event("change")); assert.deepEqual(h.closes, [false]);
  } finally { h.dispose(); }
  const desktop = drawerHarness({ narrow: false });
  try { assert.deepEqual(desktop.closes, [false]); assert.equal(desktop.document.body.style.overflow, "clip"); }
  finally { desktop.dispose(); }
});

test("stylesheet parses, uses prefixed local selectors and isolates main without restyling host tables", () => {
  const css = require("postcss").parse(readFileSync(new URL("./itrade-admin-frame.module.css", import.meta.url), "utf8"));
  css.walkRules(rule => {
    assert.ok(rule.selector.split(",").every(selector => selector.trim().startsWith(".it")), rule.selector);
    assert.ok(!/\b(table|th|td|section|h1|h2)\b/.test(rule.selector), rule.selector);
  });
  const main = css.nodes.find(rule => rule.selector === ".itFrame .itMain");
  assert.ok(main.nodes.some(decl => decl.prop === "max-width" && decl.value === "1510px"));
  const narrow = css.nodes.find(rule => rule.type === "atrule" && rule.params === "(max-width: 770px)");
  assert.ok(narrow.nodes.some(rule => rule.selector === ".itFrame .itSidebar" && rule.nodes.some(decl => decl.prop === "display" && decl.value === "none")));
  assert.ok(narrow.nodes.some(rule => rule.selector === ".itFrame .itSidebarOpen" && rule.nodes.some(decl => decl.prop === "position" && decl.value === "fixed")));
});
