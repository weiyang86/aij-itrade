import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({
  transpileOnly: true, skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", jsx: "react-jsx", esModuleInterop: true, target: "ES2022" },
});
// SSR needs only class names. Browser CSS/layout verification belongs to integration.
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) }; };
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { LoginFormModel, validateLogin, nextLoginMethod, safeLoginError, passwordLimits } = require("./model.ts");
const { fixtureOptions, TEST_PASSWORD, TEST_EMAIL, TEST_PHONE } = require("./fixtures.ts");
const { ITradeLoginForm, ITradeLoginPreview } = require("./login-form.tsx");
const rejection = { authenticated: false, error: { code: "INVALID_CREDENTIALS", message: "unsafe service detail", correlationId: "test-request-42" } };
const fill = model => { model.changeField("identifier", TEST_EMAIL); model.changeField("password", TEST_PASSWORD); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

test("email trims surrounding whitespace and normalizes only the domain; password is byte-for-byte unchanged", () => {
  const result = validateLogin(fixtureOptions(), { identifier: `  ${TEST_EMAIL}  `, dial: "+86", password: TEST_PASSWORD });
  assert.deepEqual(result.input, { method: "email", identifier: "Synthetic@example.invalid", password: TEST_PASSWORD });
});

test("international telephone supports arbitrary dial codes, full + / 00 numbers, and formatting separators", () => {
  for (const [dial, identifier, expected] of [
    ["+44", "20 7946 0958", TEST_PHONE], ["+49", "(30) 1234-5678", "+493012345678"],
    ["not-used", "+65 8123 4567", "+6581234567"], ["", "0044 20 7946 0958", TEST_PHONE],
    ["+62", "812-3456-7890", "+6281234567890"],
  ]) assert.equal(validateLogin(fixtureOptions({ method: "phone" }), { identifier, dial, password: TEST_PASSWORD }).input.identifier, expected);
});

test("invalid / overlong identifiers and passwords produce actionable field errors", () => {
  for (const identifier of ["", "a@b", "a@@b.invalid", "a b@example.invalid", `${"a".repeat(109)}@example.invalid`]) {
    assert.ok(validateLogin(fixtureOptions(), { identifier, dial: "+86", password: TEST_PASSWORD }).fields.identifier);
  }
  for (const [dial, identifier] of [["+0", "81234567"], ["+1234", "81234567"], ["+44", "20ext1"], ["+44", ""], ["+44", "+012345678"], ["+44", "+1234567890123456"]]) {
    assert.equal(validateLogin(fixtureOptions({ method: "phone" }), { identifier, dial, password: TEST_PASSWORD }).input, null);
  }
  for (const password of ["", "short", "a".repeat(129)]) assert.ok(validateLogin(fixtureOptions(), { identifier: TEST_EMAIL, dial: "+86", password }).fields.password);
  // Whitespace is part of the secret; a host can use a different legacy length constraint.
  assert.ok(validateLogin(fixtureOptions(), { identifier: TEST_EMAIL, dial: "+86", password: " ".repeat(8) }).input);
  assert.ok(validateLogin(fixtureOptions({ passwordMinLength: 4 }), { identifier: TEST_EMAIL, dial: "+86", password: "four" }).input);
  assert.deepEqual(passwordLimits(fixtureOptions({ passwordMinLength: 999, passwordMaxLength: -1 })), { min: 1, max: 1 });
});

test("normal, empty and unsupported method lists fail closed and never call the host", async () => {
  for (const overrides of [{ supportedMethods: [] }, { supportedMethods: ["phone"] }, { method: "", supportedMethods: ["email", "phone"] }]) {
    let calls = 0;
    const model = new LoginFormModel(fixtureOptions({ ...overrides, onSubmit: () => { calls++; return rejection; } }));
    fill(model); await model.submit();
    assert.equal(calls, 0); assert.equal(model.getSnapshot().canSubmit, false);
    assert.match(model.getSnapshot().error.message, /尚未开放/);
  }
  const model = new LoginFormModel(fixtureOptions()); fill(model); await model.submit();
  assert.equal(model.getSnapshot().canSubmit, false); assert.equal(model.getSnapshot().pending, false);
});

test("invalid submissions focus the first invalid field, announce errors and do not invoke onSubmit", async () => {
  let calls = 0;
  const model = new LoginFormModel(fixtureOptions({ onSubmit: () => { calls++; return rejection; } }));
  await model.submit();
  assert.equal(calls, 0); assert.equal(model.getSnapshot().focus, "identifier");
  assert.ok(model.getSnapshot().fieldErrors.password); assert.equal(model.getSnapshot().focusVersion, 1);
  model.changeField("identifier", TEST_EMAIL); await model.submit();
  assert.equal(model.getSnapshot().focus, "password");
});

test("synchronous duplicate submits and pending input changes are locked before the callback resolves", async () => {
  const job = deferred(); let calls = 0, input;
  const options = fixtureOptions({ onSubmit: data => { calls++; input = data; return job.promise; } });
  const model = new LoginFormModel(options); fill(model);
  const submitted = model.submit(); await model.submit(); await model.submit();
  model.changeField("password", "attempted-overwrite");
  assert.equal(calls, 1); assert.equal(model.getSnapshot().pending, true); assert.equal(model.getSnapshot().canSubmit, false);
  assert.equal(input.password, TEST_PASSWORD); assert.equal(model.getSnapshot().password, TEST_PASSWORD);
  job.resolve(rejection); await submitted;
  assert.equal(model.getSnapshot().pending, false); assert.equal(model.getSnapshot().canSubmit, true);
  assert.equal(model.getSnapshot().password, ""); assert.equal(model.getSnapshot().focus, "error");
});

test("host pending independently blocks submission even if no local promise exists", async () => {
  let calls = 0;
  const options = fixtureOptions({ onSubmit: () => { calls++; return rejection; } });
  const model = new LoginFormModel(options); fill(model); model.configure({ ...options, pending: true }); await model.submit();
  assert.equal(calls, 0); assert.equal(model.getSnapshot().pending, true);
  model.configure(options); await model.submit(); assert.equal(calls, 1);
});

test("callback rejection and synchronous throw recover, clear secrets and allow a fresh retry", async () => {
  for (const onSubmit of [() => { throw new Error(TEST_PASSWORD); }, () => Promise.reject(new Error(TEST_PASSWORD))]) {
    const options = fixtureOptions({ onSubmit }); const model = new LoginFormModel(options); fill(model); await model.submit();
    assert.equal(model.getSnapshot().pending, false); assert.equal(model.getSnapshot().canSubmit, true);
    assert.equal(model.getSnapshot().password, ""); assert.equal(model.getSnapshot().error.code, "LOGIN_CALLBACK_FAILED");
    assert.ok(!JSON.stringify(model.getSnapshot().error).includes(TEST_PASSWORD));
    let calls = 0; model.configure({ ...options, onSubmit: () => { calls++; return rejection; } });
    model.changeField("password", TEST_PASSWORD); await model.submit(); assert.equal(calls, 1);
  }
});

test("controlled email / international phone switches clear old password/error and ignore late responses", async () => {
  const job = deferred(); let requestedMethod;
  const options = fixtureOptions({ error: rejection.error, onMethodChange: method => { requestedMethod = method; }, onSubmit: () => job.promise });
  const model = new LoginFormModel(options); fill(model); model.showPassword(true); const oldSubmit = model.submit();
  model.chooseMethod("phone"); assert.equal(requestedMethod, "phone");
  assert.equal(model.getSnapshot().password, ""); assert.equal(model.getSnapshot().error, null); assert.equal(model.getSnapshot().showPassword, false);
  const phoneOptions = { ...options, method: "phone" }; model.configure(phoneOptions);
  model.changeField("dial", "+44"); model.changeField("identifier", "20 7946 0958"); model.changeField("password", TEST_PASSWORD);
  job.resolve(rejection); await oldSubmit;
  assert.equal(model.getSnapshot().method, "phone"); assert.equal(model.getSnapshot().error, null);
  assert.equal(model.getSnapshot().password, TEST_PASSWORD); assert.equal(model.getSnapshot().pending, false);
  // An unchanged host error is suppressed across rerenders and switches.
  model.configure({ ...phoneOptions, error: { ...rejection.error } }); assert.equal(model.getSnapshot().error, null);
  let submitted;
  model.configure({ ...phoneOptions, onSubmit: input => { submitted = input; return rejection; } }); await model.submit();
  assert.equal(submitted.identifier, TEST_PHONE);
  model.chooseMethod("email"); model.configure(options);
  assert.equal(model.getSnapshot().password, ""); assert.equal(model.getSnapshot().identifier, ""); assert.equal(model.getSnapshot().error, null);
});

test("external method/support changes invalidate the request generation; disposal drops late failures", async () => {
  for (const change of [model => model.configure(fixtureOptions({ method: "phone" })), model => model.configure(fixtureOptions({ supportedMethods: [] })), model => model.dispose()]) {
    const job = deferred(); const model = new LoginFormModel(fixtureOptions({ onSubmit: () => job.promise })); fill(model);
    const submitted = model.submit(); change(model); job.reject(new Error("late service failure")); await submitted;
    assert.equal(model.getSnapshot().password, ""); assert.equal(model.getSnapshot().error, null);
  }
});

test("success-shaped callback result never creates authenticated state or a session", async () => {
  const model = new LoginFormModel(fixtureOptions({ onSubmit: () => ({ authenticated: true }) })); fill(model); await model.submit();
  assert.equal(model.getSnapshot().password, ""); assert.equal(model.getSnapshot().error, null);
  assert.equal(Object.hasOwn(model.getSnapshot(), "authenticated"), false);
  assert.ok(!model.getSnapshot().notice.includes("成功"));
});

test("errors expose safe generic text and constrained correlation IDs, with no raw secrets", () => {
  const mapped = safeLoginError({ code: "INVALID_CREDENTIALS", message: TEST_PASSWORD, correlationId: "test-request-42" }, [TEST_PASSWORD]);
  assert.equal(mapped.correlationId, "test-request-42"); assert.ok(!mapped.message.includes(TEST_PASSWORD));
  for (const correlationId of ["<script>alert(1)</script>", "a".repeat(129), "jwt.secret.value", "fixture-only", TEST_EMAIL]) {
    assert.equal(safeLoginError({ ...rejection.error, correlationId }, ["fixture-only", TEST_EMAIL]).correlationId, null);
  }
  assert.equal(typeof safeLoginError({ ...rejection.error, code: "__proto__" }).message, "string");
});

test("keyboard tab traversal wraps, skips unsupported methods and leaves Tab/Enter to native behavior", () => {
  assert.equal(nextLoginMethod("ArrowRight", "email", ["email", "phone"]), "phone");
  assert.equal(nextLoginMethod("ArrowRight", "phone", ["email", "phone"]), "email");
  assert.equal(nextLoginMethod("ArrowLeft", "email", ["email", "phone"]), "phone");
  assert.equal(nextLoginMethod("Home", "phone", ["email", "phone"]), "email");
  assert.equal(nextLoginMethod("End", "email", ["email", "phone"]), "phone");
  assert.equal(nextLoginMethod("ArrowRight", "email", ["email"]), "email");
  for (const key of ["Tab", "Enter", " "]) assert.equal(nextLoginMethod(key, "email", ["email", "phone"]), null);
  assert.equal(nextLoginMethod("Home", "email", []), null);
});

test("method callbacks are controlled, fire once, and never run for unsupported or disabled actions", () => {
  let calls = 0; const model = new LoginFormModel(fixtureOptions({ supportedMethods: ["email"], onMethodChange: () => { calls++; } }));
  model.chooseMethod("email"); model.chooseMethod("phone"); assert.equal(calls, 0);
  const noCallback = new LoginFormModel(fixtureOptions()); noCallback.chooseMethod("phone"); assert.equal(noCallback.getSnapshot().method, "email");
  model.configure(fixtureOptions({ onMethodChange: () => { calls++; } })); model.chooseMethod("phone");
  assert.equal(calls, 1); assert.equal(model.getSnapshot().method, "email");
});

test("a throwing method callback leaves the form recoverable and never exposes exception details", () => {
  const model = new LoginFormModel(fixtureOptions({ onMethodChange: () => { throw new Error(TEST_PASSWORD); } }));
  fill(model); model.chooseMethod("phone");
  assert.equal(model.getSnapshot().method, "email"); assert.equal(model.getSnapshot().password, "");
  assert.equal(model.getSnapshot().focus, "error"); assert.ok(!model.getSnapshot().error.message.includes(TEST_PASSWORD));
  let method;
  model.configure(fixtureOptions({ onMethodChange: next => { method = next; } })); model.chooseMethod("phone");
  assert.equal(method, "phone"); assert.equal(model.getSnapshot().error, null);
});

test("real React SSR renders standalone branding/story and accessible linked tabs/fields; optional actions remain disabled", () => {
  const markup = renderToStaticMarkup(createElement(ITradeLoginPreview, fixtureOptions({ supportedMethods: ["email"] })));
  for (const text of ["AI-iTrade Brain", "国际数字贸易智能平台", "连接全球市场，", "协同处理贸易业务", "AI 数字营销", "AI 数字贸易", "AI 分析决策", "跨境沟通", "登录工作台"]) assert.ok(markup.includes(text));
  assert.match(markup, /role="tablist"/); assert.match(markup, /role="tabpanel"/); assert.match(markup, /role="alert"/); assert.match(markup, /aria-live="polite"/);
  assert.match(markup, /aria-selected="true" tabindex="0"/); assert.match(markup, /aria-selected="false" tabindex="-1" disabled=""/);
  assert.match(markup, /type="submit" disabled=""/);
  for (const text of ["立即注册", "忘记密码"]) assert.match(markup, new RegExp(`<button[^>]*disabled=""[^>]*>${text}`));
  assert.match(markup, />简体中文⌄</);
  assert.doesNotMatch(markup, /语言切换暂未开放/);
  assert.match(markup, /aria-haspopup="listbox"/);
  assert.doesNotMatch(markup, /演示账号|直接进入|本地账号|href="#register"/);
  const inputIds = [...markup.matchAll(/<input[^>]*\sid="([^"]+)"/g)].map(match => match[1]);
  for (const id of inputIds) assert.ok(markup.includes(`for="${id}"`));
});

test("SSR covers phone, no supported methods, pending and safe expandable error states", () => {
  const render = options => renderToStaticMarkup(createElement(ITradeLoginForm, fixtureOptions(options)));
  const phone = render({ method: "phone", onSubmit: () => rejection, onMethodChange: () => {} });
  assert.match(phone, /autocomplete="tel-country-code"/i); assert.match(phone, /autocomplete="tel-national"/i); assert.match(phone, /<datalist/); assert.ok(phone.includes("00 开头"));
  assert.match(render({ supportedMethods: [] }), /登录服务暂未开放/);
  assert.match(render({ pending: true, onSubmit: () => rejection }), /aria-busy="true"/);
  // Even a wired host cannot send native credential GETs before hydration.
  assert.match(phone, /type="submit" disabled=""/);
  assert.match(phone, /<input[^>]*type="password"[^>]*disabled=""/);
  const error = render({ error: { ...rejection.error, message: TEST_PASSWORD } });
  assert.match(error, /<details><summary>查看问题关联 ID/); assert.ok(!error.includes(TEST_PASSWORD));
  assert.ok(error.includes("test-request-42"));
});

test("component/model sources contain no transport, persistent account storage or role/session assignment", () => {
  for (const name of ["model.ts", "login-form.tsx"]) {
    const source = readFileSync(new URL(name, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|localStorage|sessionStorage|document\.cookie|setCookie|onAuthenticated|open-demo-role/);
  }
});
