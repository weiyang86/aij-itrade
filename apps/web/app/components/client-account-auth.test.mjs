import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({
  transpileOnly: true, skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", jsx: "react-jsx", esModuleInterop: true, target: "ES2022" },
});
require.extensions[".css"] = module => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) };
};
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ClientRegister, ClientEmailVerification, ClientPasswordResetRequest, ClientPasswordResetConfirm } = require("./client-workspaces.tsx");
const render = component => renderToStaticMarkup(createElement(component));

test("registration, verification and recovery render the shared AI-iTrade login layout", () => {
  for (const [component, heading] of [
    [ClientRegister, "创建 AI-iTrade 账号"], [ClientEmailVerification, "验证你的邮箱"],
    [ClientPasswordResetRequest, "找回密码"], [ClientPasswordResetConfirm, "设置新密码"],
  ]) {
    const html = render(component);
    assert.equal((html.match(/<main\b/g) || []).length, 1);
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.ok(html.includes(heading));
    assert.ok(html.includes("AI-iTrade Brain"));
    assert.ok(html.includes("连接全球市场，"));
    assert.ok(html.includes("协同处理贸易业务"));
    assert.doesNotMatch(html, /AIJ Foundation|FOUNDATION|在你的空间里/);
    assert.match(html, /href="\/ai-itrade\/login"/);
    assert.doesNotMatch(html, /href="\/client\/login"/);
  }
});

test("registration retains the original three identity fields and authorization boundary", () => {
  const html = render(ClientRegister);
  assert.match(html, /<form[^>]*id="client-register"/);
  assert.match(html, /<input\b(?=[^>]*type="email")(?=[^>]*autoComplete="email")[^>]*>/i);
  assert.match(html, /autoComplete="nickname"/i);
  assert.match(html, /autoComplete="new-password"/i);
  assert.match(html, /8–72 位，同时包含字母和数字，不含空格/);
  assert.match(html, /注册不会自动加入 Workspace 或获得企业权限/);
  assert.match(html, /href="\/client\/verify-email"/);
  assert.match(html, /注册并请求邮箱验证/);
  assert.doesNotMatch(html, /name="(?:workspaceId|enterpriseId|role|token)"/);
});

test("recovery without a fragment token offers the original request route instead of a reset form", () => {
  const html = render(ClientPasswordResetConfirm);
  assert.match(html, /重设链接不可用，请重新请求/);
  assert.match(html, /href="\/client\/forgot-password"/);
  assert.doesNotMatch(html, /<form\b|type="password"|密码已更新/);
});
