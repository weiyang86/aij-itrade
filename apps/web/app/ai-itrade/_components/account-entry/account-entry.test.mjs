import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({
  transpileOnly: true, skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", jsx: "react-jsx", esModuleInterop: true, target: "ES2022" },
});
// Match the existing login SSR tests: only CSS class names are substituted.
require.extensions[".css"] = module => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) };
};
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { AccountEntryLinks } = require("./index.ts");
const render = props => renderToStaticMarkup(createElement(AccountEntryLinks, props));
const destinations = html => [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)]
  .map(([, href, label]) => ({ href, label }));

test("real Next Link SSR exposes only the original two account destinations", () => {
  const html = render({ configured: true });
  assert.deepEqual(destinations(html), [
    { href: "/client/register", label: "立即注册" },
    { href: "/client/forgot-password", label: "忘记密码" },
  ]);
  assert.match(html, /<nav[^>]*aria-label="客户账号操作"/);
  assert.doesNotMatch(html, /aria-disabled|<button|<form|<input/);
  // Native anchors support Tab/Enter without replacing browser key semantics.
  assert.doesNotMatch(html, /tabindex|role="button"|onkeydown/i);
  const source = readFileSync(new URL("account-entry-links.tsx", import.meta.url), "utf8");
  assert.match(source, /import Link from "next\/link"/);
  assert.equal((source.match(/prefetch=\{false\}/g) || []).length, 2);
});

test("unconfigured and pending states have no anchor/href, no tab stop, and an explanation", () => {
  for (const [props, explanation] of [
    [{ configured: false }, "账号服务尚未配置"],
    [{ configured: false, pending: true }, "账号服务尚未配置"],
    [{ configured: true, pending: true }, "正在提交登录请求"],
  ]) {
    const html = render(props);
    assert.equal((html.match(/role="link" aria-disabled="true"/g) || []).length, 2);
    assert.doesNotMatch(html, /<a\b|\bhref=|\btabindex=|<button|<form/);
    assert.ok(html.includes(explanation));
    assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/);
  }
  assert.deepEqual(destinations(render({ configured: true, pending: false })), destinations(render({ configured: true })));
  // A missing/invalid readiness value cannot enable account navigation at runtime.
  for (const configured of [undefined, null, "true", 1]) assert.deepEqual(destinations(render({ configured })), []);
});

test("the host controls each render; availability recovers without retaining pending state", () => {
  for (const props of [{ configured: true }, { configured: true, pending: true }, { configured: false }, { configured: true }]) {
    const html = render(props);
    assert.equal(destinations(html).length, props.configured && !props.pending ? 2 : 0);
    if (props.configured && !props.pending) assert.ok(!html.includes("正在提交登录请求"));
  }
});

test("SSR uses fixed React text and ignores injected labels, children, URLs and handlers", () => {
  const attack = '<img src=x onerror="alert(1)">&returnTo=https://example.invalid';
  let invoked = false;
  for (const configured of [true, false]) {
    const base = render({ configured });
    const html = render({ configured, href: attack, returnTo: attack, label: attack, children: attack,
      onClick: () => { invoked = true; }, dangerouslySetInnerHTML: { __html: attack } });
    // useId is stable per independent SSR root; no caller content is spread into DOM.
    assert.equal(html, base);
    assert.doesNotMatch(html, /<img|<script|onerror|returnTo|example\.invalid|javascript:|[?]|&amp;/);
  }
  assert.equal(invoked, false);
});

test("guidance preserves email verification and separate workspace authorization; IDs do not collide", () => {
  const html = renderToStaticMarkup(createElement("div", null,
    createElement(AccountEntryLinks, { configured: true }), createElement(AccountEntryLinks, { configured: false })));
  assert.match(html, /注册后需验证邮箱再登录/);
  assert.match(html, /不会自动加入 Workspace 或获得企业权限/);
  const descriptions = [...html.matchAll(/aria-describedby="([^"]+)"/g)].flatMap(([, ids]) => ids.split(" "));
  assert.equal(descriptions.length, 3);
  assert.equal(new Set(descriptions).size, 3);
  for (const id of descriptions) assert.ok(html.includes(`id="${id}"`));
});

test("the four existing route modules still delegate directly to original ClientAuth pages", () => {
  for (const [route, component] of [
    ["register", "ClientRegister"], ["verify-email", "ClientEmailVerification"],
    ["forgot-password", "ClientPasswordResetRequest"], ["reset-password", "ClientPasswordResetConfirm"],
  ]) {
    const source = readFileSync(new URL(`../../../client/${route}/page.tsx`, import.meta.url), "utf8");
    assert.ok(source.includes(`import { ${component} } from "../../components/client-workspaces"`));
    assert.ok(source.includes(`return <${component} />`));
  }
  const source = readFileSync(new URL("account-entry-links.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\bfetch\s*\(|localStorage|sessionStorage|document\.cookie|\bwindow\b|\btoken\b|<form|<input/i);
});

test("scoped CSS keeps the existing login palette and lets links wrap inside narrow cards", () => {
  const css = readFileSync(new URL("account-entry.module.css", import.meta.url), "utf8");
  assert.match(css, /\.entry\s*\{[^}]*min-width:\s*0;[^}]*width:\s*100%/);
  assert.match(css, /\.links\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;/);
  assert.match(css, /\.action\s*\{[^}]*max-width:\s*100%;[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(css, /\.action\[href\]:focus-visible\s*\{[^}]*outline:\s*2px solid #4292ff;[^}]*outline-offset:\s*3px/);
  assert.match(css, /color:\s*#095fca/);
  assert.doesNotMatch(css, /(?:^|\})\s*(?:html|body|:root|\*)\b|white-space:\s*nowrap|position:\s*(?:fixed|absolute)|width:\s*\d+(?:px|rem|vw)/);
  // These are source constraints, not measured 1440/390 browser acceptance.
});
