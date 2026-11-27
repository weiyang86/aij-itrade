import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ transpileOnly: true, skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", jsx: "react-jsx", esModuleInterop: true, target: "ES2022" } });
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) }; };
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { validateLogin, LoginFormModel } = require("../login-form/model.ts");
const { EmailLogin, AIJ_EMAIL_LOGIN_SERVER_POLICY: serverPolicy } = require("./email-login.tsx");
const rejection = { authenticated: false, error: { code: "INVALID_CREDENTIALS", message: "unsafe-secret", correlationId: "test-rejected" } };
const options = overrides => ({ method: "email", supportedMethods: ["email"], pending: false, error: null,
  passwordMinLength: 1, passwordMaxLength: 72, serverPolicy, ...overrides });
const draft = (identifier = "Synthetic@EXAMPLE.INVALID", password = "x") => ({ identifier, password, dial: "+86" });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const fill = model => { model.changeField("identifier", "Synthetic@example.invalid"); model.changeField("password", "x"); };

// Valid-looking domains/local parts stay within the server validator's individual limits.
const email = length => {
  const labels = []; let remaining = length - 14;
  while (remaining > 63) { labels.push("a".repeat(60)); remaining -= 61; }
  labels.push("b".repeat(remaining));
  return `MiXeD@${labels.join(".")}.invalid`;
};

test("service-aligned email accepts 121/254 characters and folds the whole identifier after trim", () => {
  for (const length of [121, 254]) {
    const identifier = email(length);
    assert.equal(identifier.length, length);
    const checked = validateLogin(options(), draft(`  ${identifier}  `));
    assert.equal(checked.input?.identifier, identifier.toLowerCase());
  }
  assert.equal(validateLogin(options(), draft(email(255))).input, null);
  // Lowercasing may expand a Unicode code point; the normalized bound still wins.
  assert.equal(validateLogin(options(), draft(email(254).replace("M", "İ"))).input, null);
});

test("legacy one-character/space passwords pass unchanged without registration-strength rules", () => {
  for (const password of ["x", " ", " MiXeD ", "旧", "\t"]) {
    assert.equal(validateLogin(options(), draft(undefined, password)).input?.password, password);
  }
  assert.equal(validateLogin(options(), draft(undefined, "")).input, null);
});

test("UTF-8 72 bytes pass, 73 bytes fail even under the character limit", () => {
  for (const password of ["a".repeat(72), "旧".repeat(24), "😀".repeat(18)]) {
    assert.equal(Buffer.byteLength(password), 72);
    assert.equal(validateLogin(options(), draft(undefined, password)).input?.password, password);
    assert.match(validateLogin(options(), draft(undefined, password + "a")).fields.password, /72.*字节/);
  }
});

test("omitting service policy preserves 120/local-part/128 defaults", () => {
  const defaults = options({ serverPolicy: undefined, passwordMinLength: undefined, passwordMaxLength: undefined });
  assert.equal(validateLogin(defaults, draft(email(121), "a".repeat(8))).input, null);
  const checked = validateLogin(defaults, draft(undefined, "旧".repeat(128)));
  assert.equal(checked.input?.identifier, "Synthetic@example.invalid");
  assert.equal(checked.input?.password.length, 128);
});

test("accepted result reports only strict true or sanitized service rejection", async () => {
  for (const result of [{ authenticated: true }, rejection, { authenticated: "true" }, null]) {
    const received = [];
    const model = new LoginFormModel(options({ onSubmit: async () => result, onResult: value => received.push(value) }));
    fill(model); await model.submit();
    assert.equal(received.length, typeof result?.authenticated === "boolean" ? 1 : 0);
    if (result?.authenticated === false) {
      assert.equal(received[0].error.correlationId, "test-rejected");
      assert.ok(!received[0].error.message.includes("unsafe-secret"));
    }
    assert.equal(model.getSnapshot().password, "");
  }
});

test("replaced transport, host error, scope/method change and disposal cancel callbacks", async () => {
  for (const cancel of [
    (model, config) => model.configure({ ...config, onSubmit: async () => rejection }),
    (model, config) => model.configure({ ...config, error: rejection.error }),
    (model, config) => model.configure({ ...config, supportedMethods: [] }),
    (model, config) => model.configure({ ...config, method: "phone" }),
    model => model.dispose(),
  ]) {
    const job = deferred(); let accepted = 0;
    const config = options({ onSubmit: () => job.promise, onResult: () => { accepted++; } });
    const model = new LoginFormModel(config); fill(model); const pending = model.submit();
    cancel(model, config); job.resolve({ authenticated: true }); await pending;
    assert.equal(accepted, 0); assert.equal(model.getSnapshot().password, "");
  }
});

test("external pending suppresses authentication notification while completion clears the secret", async () => {
  const job = deferred(); let accepted = 0;
  const config = options({ onSubmit: () => job.promise, onResult: () => { accepted++; } });
  const model = new LoginFormModel(config); fill(model); const pending = model.submit();
  model.configure({ ...config, pending: true }); job.resolve({ authenticated: true }); await pending;
  assert.equal(accepted, 0); assert.equal(model.getSnapshot().pending, true); assert.equal(model.getSnapshot().password, "");
});

test("EmailLogin renders frozen Brain composition, 254/1/72 hints and a truly disabled phone tab", () => {
  const html = renderToStaticMarkup(createElement(EmailLogin, { pending: false, error: null,
    onSubmit: async () => rejection, onAuthenticated: () => {} }));
  for (const text of ["AI-iTrade Brain", "连接全球市场，", "手机号登录尚未配置", "72 字节"]) assert.ok(html.includes(text));
  assert.match(html, /type="email"[^>]*maxLength="254"/i);
  assert.match(html, /type="password"[^>]*minLength="1" maxLength="72"/i);
  assert.match(html, /aria-selected="false" tabindex="-1" disabled=""[^>]*>[\s\S]*?手机号<\/button>/);
});

test("email adaptation does not implement transport, navigation, persistence or credential/session ownership", () => {
  const source = readFileSync(new URL("email-login.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\bfetch\s*\(|\brouter\b|localStorage|sessionStorage|document\.cookie|setCookie|\btoken\b/i);
});
