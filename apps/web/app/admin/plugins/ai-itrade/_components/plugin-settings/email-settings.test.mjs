import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ transpileOnly: true, skipProject: true, compilerOptions: { module: "CommonJS", moduleResolution: "Node", target: "ES2022", jsx: "react-jsx", esModuleInterop: true } });
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: {} }; };
const { parseMailSnapshot, mailFailure } = require("./email-contract.ts");
const { emailRequestFeedback } = require("../../../../../components/client-account-auth-feedback.ts");
const { EmailSettings } = require("./email-settings.tsx");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const snapshot = () => ({ settings: { enabled: false, host: "", port: 465, tlsMode: "implicit", from: "", clientOrigin: "" }, version: 0,
  updatedAt: null, auditLogId: null, credentials: { username: false, password: false }, canEdit: true, canManageSecrets: false, externalVerification: "not_run" });
test("mail response projection exposes only safe fields and never treats configuration as verified public delivery", () => {
  const value = parseMailSnapshot({ ...snapshot(), credentialRefs: { password: "PRIVATE" } });
  assert.doesNotMatch(JSON.stringify(value), /PRIVATE|credentialRefs/);
  for (const patch of [{ externalVerification: "verified" }, { version: -1 }, { credentials: {} }, { settings: { ...snapshot().settings, password: "PRIVATE" } }]) assert.throws(() => parseMailSnapshot({ ...snapshot(), ...patch }));
  assert.equal(mailFailure({ status: 409 }).conflict, true);
  assert.equal(mailFailure({ status: 403 }).denied, true);
  assert.doesNotMatch(mailFailure(new Error("PRIVATE")).message, /PRIVATE/);
});
test("registration feedback reports test-only, unsupported QQ and unavailable delivery truthfully without identity claims", () => {
  assert.match(emailRequestFeedback({ accepted: true, delivery: { mode: "local_test", recipientSupported: false } }), /无法向 QQ/);
  assert.match(emailRequestFeedback({ accepted: true, delivery: { mode: "local_test", recipientSupported: true } }), /测试收件箱/);
  assert.match(emailRequestFeedback({ accepted: true, delivery: { mode: "test", recipientSupported: true } }), /不会向真实邮箱投递/);
  assert.match(emailRequestFeedback({ accepted: true, delivery: { mode: "unavailable", recipientSupported: false } }), /尚不可用/);
  for (const value of [undefined, {}, { accepted: true }, { accepted: true, delivery: { mode: "smtp", recipientSupported: true } }]) {
    assert.match(emailRequestFeedback(value), /受理不代表已送达/);
    assert.doesNotMatch(emailRequestFeedback(value), /邮箱已存在|已发送|注册成功/);
  }
});
test("mail panel has no invented saved state before the original Admin request completes", () => {
  const html = renderToStaticMarkup(createElement(EmailSettings, { request: async () => { throw new Error("SSR must not fetch"); }, canManageSecrets: false }));
  assert.match(html, /注册与密码邮件/); assert.match(html, /配置尚未读取/); assert.match(html, /公网投递未验证/);
  assert.doesNotMatch(html, /尚未启用|配置已保存|保存邮件配置/);
});
