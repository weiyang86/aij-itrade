const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
require("ts-node").register({ transpileOnly: true, skipProject: true, compilerOptions: { module: "CommonJS", moduleResolution: "Node", jsx: "react-jsx", target: "ES2020", esModuleInterop: true } });
// Only CSS names are stubbed; production TSX and React's actual server renderer run below.
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) }; };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ITradeShell } = require("./ITradeShell.tsx");
const { ShellPopover } = require("./Popover.tsx");
const { shellNavigation, shellNavigationGroups, shellState } = require("./model.ts");
const { bindDisclosure } = require("./disclosure.ts");
const { syntheticShellContext, SyntheticShellPreview } = require("./preview-fixture.tsx");
const context = () => ({ ...structuredClone(syntheticShellContext), navigationItems: [{ id: "overview", label: "工作区概览", href: "/ai-itrade", permission: "workspace.context.read" }], permissions: ["workspace.context.read"] });
const props = () => ({ loading: false, error: null, data: context(), activeHref: "/ai-itrade", children: "PROTECTED_CHILD" });
const render = input => renderToStaticMarkup(React.createElement(ITradeShell, input));
const projectedShell = input => {
  const localized = ITradeShell(input).props.children;
  return localized.type(localized.props);
};
function elements(node) {
  if (!node || typeof node !== "object") return [];
  return [node, ...React.Children.toArray(node.props?.children).flatMap(elements)];
}
// Shallow handler tests replace only state hooks; no DOM/hydration claim. SSR above is unmocked.
function readyTree(input, run) {
  const state = test.mock.method(React, "useState", () => [null, () => {}]);
  const callback = test.mock.method(React, "useCallback", fn => fn);
  try {
    // B45 wraps the unchanged shell with a locale provider and a pure state projection.
    const element = projectedShell(input);
    return run(elements(element.type(element.props)));
  }
  finally { state.mock.restore(); callback.mock.restore(); }
}

test("real one-entry host renders only authorized input, one current link and protected content", () => {
  const html = render(props());
  assert.match(html, /PROTECTED_CHILD/); assert.match(html, /工作区概览/);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  for (const label of ["AI 数字营销", "AI 数字贸易", "系统设置", "数据湖仓"]) assert.ok(!html.includes(label));
  assert.match(html, /class="currentScope"><span>当前空间<\/span>/);
  assert.ok(!/class="currentScope"><span>当前企业<\/span>/.test(html));
});
test("full viewport layout is opt-in and preserves the scope control and page content", () => {
  const standard = render(props());
  const full = render({ ...props(), fillViewport: true, scopeControl: "ENTERPRISE_PICKER" });
  assert.doesNotMatch(standard, /class="main fillMain/);
  assert.match(full, /class="main fillMain/);
  assert.match(full, /ENTERPRISE_PICKER/);
  assert.match(full, /PROTECTED_CHILD/);
});
test("loading, empty, denied and error discard stale protected content, nav, account and scope slot", () => {
  const base = props(); base.scopeControl = "PROTECTED_SCOPE_CONTROL";
  const cases = [
    { loading: true }, { data: null }, { error: { code: "ACCESS_DENIED", message: "拒绝", correlationId: "test-correlation" } },
    { error: { code: "SESSION_REQUIRED", message: "请登录", correlationId: null } },
    { error: { code: "HOST_UNAVAILABLE", message: "暂不可用", correlationId: null } },
    { data: { ...base.data, navigationItems: [] } }, { activeHref: "/not-authorized" },
    { data: { ...base.data, currentScope: { ...base.data.currentScope, id: "" } } },
  ];
  for (const change of cases) {
    const html = render({ ...base, ...change });
    for (const secret of ["PROTECTED_CHILD", "PROTECTED_SCOPE_CONTROL", "预览账号", "工作区概览"]) assert.ok(!html.includes(secret), JSON.stringify(change));
  }
  assert.match(render({ ...base, ...cases[2] }), /test-correlation/);
});
test("filtering uses effective host permission, rejects unsafe URLs, removes duplicate ids; no invented entries", () => {
  const data = context(); data.navigationItems.push(
    { id: "forbidden", label: "禁用菜单", permission: "missing", href: "/forbidden" },
    { ...data.navigationItems[0], label: "重复项" },
    { id: "script", label: "危险链接", permission: "workspace.context.read", href: "javascript:alert(1)" },
    { id: "external", label: "外站", permission: "workspace.context.read", href: "//external.invalid" },
  );
  assert.deepEqual(shellNavigation(data).map(item => item.id), ["overview"]);
  assert.equal(shellState({ ...props(), data }).kind, "ready");
  assert.equal(shellState({ ...props(), data: { ...data, permissions: [] } }).kind, "empty");
});
test("grouping preserves exactly authorized original entries and orphan child navigation remains reachable", () => {
  const data = context();
  data.navigationItems.push({ id: "marketing", label: "营销任务", permission: "workspace.context.read", href: "/ai-itrade/marketing" },
    { id: "website-builder", label: "AI建站", permission: "workspace.context.read", href: "/ai-itrade/website-builder" },
    { id: "campaigns", label: "活动与线索", permission: "workspace.context.read", href: "/ai-itrade/campaigns" },
    { id: "marketing-collaboration", label: "分派", permission: "missing", href: "/ai-itrade/marketing-collaboration" });
  const authorized = shellNavigation(data), groups = shellNavigationGroups(authorized);
  assert.deepEqual(groups.flatMap(g => [g.item.id, ...g.children.map(c => c.id)]).sort(), authorized.map(i => i.id).sort());
  assert.deepEqual(groups.find(g => g.item.id === "marketing").children.map(c => c.id), ["website-builder", "campaigns"]);
  assert.deepEqual(shellNavigationGroups(authorized.filter(i => i.id !== "marketing")).map(g => g.item.id), ["overview", "website-builder", "campaigns"]);
  const html = render({ ...props(), data, activeHref: "/ai-itrade/website-builder" });
  assert.match(html, /<details[^>]*open/); assert.match(html, /href="\/ai-itrade\/website-builder"/);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1); assert.ok(!html.includes("营销任务协作"));
});
test("legacy knowledge URLs stay authorized and highlight the single library entry", () => {
  const data = context();
  const entries = [
    ["rag", "RAG 对话", "rag"],
    ["knowledge", "知识资料", "enterprise-knowledge"],
    ["knowledge-sharing", "旧共享目录", "knowledge-sharing"],
    ["shared-knowledge-questions", "旧共享问答", "shared-knowledge-questions"],
  ];
  data.navigationItems.push(...entries.map(([id, label, route]) => ({ id, label, href: "/ai-itrade/" + route, permission: "workspace.context.read" })));
  const input = { ...props(), data, activeHref: "/ai-itrade/shared-knowledge-questions" };
  assert.equal(shellState(input).kind, "ready");
  const html = render(input);
  const currentLink = html.match(/<a\b[^>]*aria-current="page"[^>]*>/)?.[0] ?? "";
  assert.match(currentLink, /href="\/ai-itrade\/enterprise-knowledge"/);
  assert.match(html, /RAG 对话/);
  assert.doesNotMatch(html, /旧共享目录|旧共享问答/);
  const denied = { ...input, data: { ...data, navigationItems: data.navigationItems.filter(item => item.id !== "shared-knowledge-questions") } };
  assert.equal(shellState(denied).kind, "denied");
});
test("prototype order and settings footer survive shuffled input; duplicate href has only one current", () => {
  const data = structuredClone(syntheticShellContext); data.navigationItems.reverse();
  const html = render({ ...props(), data, activeHref: "#", onNavigate() {} });
  assert.deepEqual(shellNavigation(data).map(item => item.id), ["dashboard", "app-center", "marketing", "trade", "analysis", "communication", "rag", "knowledge", "lakehouse", "settings"]);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /aria-label="个人设置"/);
});
test("enterprise mapping, long names and controlled scope/identity changes render exact new input", () => {
  const base = props(); const long = "很长的企业名称LongUnbrokenEnterprise".repeat(12);
  base.data.identity.displayName = long; base.data.currentScope.role = long;
  const html = render({ ...base, enterpriseScope: { id: "enterprise-1", name: long } });
  assert.match(html, /当前企业/); assert.ok(html.includes(long));
  const changed = { ...base, data: { ...base.data, currentScope: { ...base.data.currentScope, id: "changed", name: "更新后的空间" } }, enterpriseScope: null };
  assert.match(render(changed), /更新后的空间/);
  assert.ok(!/class="currentScope"><span>当前企业<\/span>/.test(render(changed)));
  assert.notEqual(projectedShell(base).key, projectedShell(changed).key);
});
test("native links remain navigable, controlled click/Enter activation calls navigation once; modifiers stay native", () => {
  let calls = 0, prevented = 0, received;
  const base = { ...props(), onNavigate: item => { calls++; received = item; } };
  readyTree(base, nodes => {
    const link = nodes.find(node => node.type === "a" && node.props["aria-current"] === "page");
    const click = { button: 0, preventDefault() { prevented++; } };
    link.props.onClick(click); assert.equal(calls, 1); assert.equal(prevented, 1); assert.equal(received, base.data.navigationItems[0]);
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) link.props.onClick({ ...click, ...modifier });
    assert.equal(calls, 1); assert.equal(prevented, 1);
  });
  assert.match(render(props()), /href="\/ai-itrade"/);
});
test("notice, sign-out, retry, language and search handlers invoke host once; values remain controlled", () => {
  const counts = { notice: 0, signout: 0, retry: 0, language: 0, search: 0, change: 0 };
  const base = { ...props(), onOpenNotices: () => counts.notice++, onSignOut: () => counts.signout++,
    search: { value: "受控词", onChange: value => { assert.equal(value, "更新词"); counts.change++; }, onSubmit: value => { assert.equal(value, "受控词"); counts.search++; } },
    language: { value: "zh", options: [{ value: "zh", label: "简体中文", mark: "简" }, { value: "en", label: "English", mark: "EN" }], onChange: value => { assert.equal(value, "en"); counts.language++; } } };
  readyTree(base, nodes => {
    nodes.find(node => node.type === "button" && node.props.title === "打开通知").props.onClick();
    nodes.find(node => node.type === "button" && node.props.title === "退出当前账号").props.onClick();
    nodes.find(node => node.type === "button" && node.props.children === "English").props.onClick();
    nodes.find(node => node.type === "form").props.onSubmit({ preventDefault() {} });
    nodes.find(node => node.type === "input").props.onChange({ target: { value: "更新词" } });
  });
  const retryTree = elements(projectedShell({ ...props(), data: null, onRetry: () => counts.retry++ }));
  retryTree.find(node => node.type === "button").props.onClick();
  assert.deepEqual(counts, { notice: 1, signout: 1, retry: 1, language: 1, search: 1, change: 1 });
  assert.match(render(base), /value="受控词"/);
});
test("missing callbacks disable unavailable actions with explanations; preview has ten nonrouting actions", () => {
  const html = render(props());
  assert.match(html, /disabled="" title="全局搜索尚未接入"/);
  assert.match(html, /title="通知尚未接入"/); assert.match(html, /界面语言切换尚未接入/);
  readyTree(props(), nodes => assert.equal(nodes.find(node => node.props?.title === "退出登录尚未接入").props.disabled, true));
  const preview = renderToStaticMarkup(React.createElement(SyntheticShellPreview));
  assert.match(preview, /预览数据/); assert.ok(!preview.includes("合成")); assert.ok(!preview.includes("href="));
  assert.equal((preview.match(/预览动作尚未接入/g) || []).length, 10);
});
test("account menu shows personal settings and sign out without unavailable placeholders", () => {
  const input = { ...props(), onSignOut() {} };
  input.data.navigationItems.push({ id: "settings", label: "个人设置", permission: "workspace.context.read", href: "/ai-itrade/settings" });
  readyTree(input, nodes => {
    const profile = nodes.find(node => node.type === ShellPopover && node.props.label.startsWith("账号："));
    const actions = elements(profile).filter(node => node.type === "a" || node.type === "button");
    assert.deepEqual(actions.map(action => action.props.children), ["个人设置", ["切换账号 / 退出登录", false]]);
  });
});
test("disclosure uses native button semantics, closes on Tab leave and toggle, hidden panel absent", () => {
  let opened = 0, closed = 0;
  const mocks = [test.mock.method(React, "useId", () => "test-popover"), test.mock.method(React, "useRef", () => ({ current: null })), test.mock.method(React, "useEffect", () => {})];
  try {
    const input = { label: "账号", trigger: "账号", open: false, onOpen: () => opened++, onClose: () => closed++, children: "菜单" };
    let tree = ShellPopover(input), nodes = elements(tree), button = nodes.find(node => node.type === "button");
    assert.equal(button.props.type, "button"); assert.equal(button.props["aria-expanded"], false); assert.ok(!nodes.some(node => node.props?.role === "dialog"));
    button.props.onClick(); assert.equal(opened, 1);
    tree = ShellPopover({ ...input, open: true }); nodes = elements(tree); button = nodes.find(node => node.type === "button");
    assert.equal(button.props["aria-expanded"], true); assert.equal(nodes.find(node => node.props?.role === "dialog").props.tabIndex, -1);
    tree.props.onBlur({ currentTarget: { contains: () => true }, relatedTarget: {} }); assert.equal(closed, 0);
    tree.props.onBlur({ currentTarget: { contains: () => false }, relatedTarget: {} }); assert.equal(closed, 1);
    button.props.onClick(); assert.equal(closed, 2);
  } finally { mocks.forEach(mock => mock.mock.restore()); }
});
test("actual disclosure binding focuses action; Escape restores trigger, outside dismisses, cleanup detaches", () => {
  const owner = new EventTarget(); let focus = "none", closed = 0;
  const trigger = { focus() { focus = "trigger"; } }, action = { focus() { focus = "action"; } };
  const root = { contains: target => target === owner, ownerDocument: owner };
  const panel = { querySelector: () => action, focus() { focus = "panel"; } };
  const cleanup = bindDisclosure(root, trigger, panel, () => closed++, owner);
  assert.equal(focus, "action");
  const enter = new Event("keydown"); Object.defineProperty(enter, "key", { value: "Enter" }); owner.dispatchEvent(enter); assert.equal(closed, 0);
  const escape = new Event("keydown", { cancelable: true }); Object.defineProperty(escape, "key", { value: "Escape" }); owner.dispatchEvent(escape);
  assert.equal(closed, 1); assert.equal(focus, "trigger"); assert.equal(escape.defaultPrevented, true);
  owner.dispatchEvent(new Event("pointerdown")); assert.equal(closed, 1);
  const outside = new EventTarget();
  cleanup(); owner.dispatchEvent(escape); assert.equal(closed, 1);
  const handlers = {}; const doc = { addEventListener: (name, fn) => { handlers[name] = fn; }, removeEventListener: name => { delete handlers[name]; } };
  const detach = bindDisclosure(root, trigger, { ...panel, querySelector: () => null }, () => closed++, doc);
  assert.equal(focus, "panel"); handlers.pointerdown({ target: outside }); assert.equal(closed, 2); detach(); assert.equal(Object.keys(handlers).length, 0);
});
test("local CSS parses with responsive 320/390/820/1440 guardrails and no root/global mutation", () => {
  const css = readFileSync(path.join(__dirname, "shell.module.css"), "utf8");
  const parsed = require("postcss").parse(css); assert.ok(parsed.nodes.length > 30);
  assert.ok(!/(^|\})\s*(?::root|html|body)\s*\{/.test(css));
  assert.match(css, /grid-template-columns: var\(--nav-width\) minmax\(0, 1fr\)/);
  assert.match(css, /\.shell \.main[^}]*max-width: none; margin: 0;/);
  assert.match(css, /max-width: calc\(100vw - var\(--nav-width\) - 2 \* var\(--page-pad\)\)/);
  // CSS geometry budget (not browser layout): narrow icon rail + toolbar leave positive search space.
  for (const width of [320, 390, 820, 1440]) {
    const unit = width <= 540 ? 13 : width <= 820 ? 12 : Math.max(10, Math.min(18, width / 90));
    const rail = (width <= 540 ? 3.4 : width <= 820 ? 4.8 : 15.7) * unit;
    const padding = (width <= 540 ? .76 : width <= 820 ? 1.15 : 2) * unit;
    assert.ok(width - rail - 2 * padding > 0);
    if (width <= 540) assert.ok(width - rail - 2 * padding - (2.25 + 2.48 + 2.6 + .52 + .35) * unit > 0);
  }
});
/* eslint @typescript-eslint/no-require-imports: "off" */
/* global require, __dirname, Event, EventTarget, structuredClone */
