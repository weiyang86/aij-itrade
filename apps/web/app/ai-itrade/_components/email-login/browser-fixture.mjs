import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EmailLogin } from "./email-login.tsx";

// Synthetic callbacks exercise the production component, not live authentication.
const results = [];
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const tick = () => new Promise(done => setTimeout(done, 0));
const rejection = { authenticated: false, error: { code: "INVALID_CREDENTIALS", message: "DO-NOT-RENDER", correlationId: "browser-rejected" } };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const email = length => {
  const labels = []; let remaining = length - 14;
  while (remaining > 63) { labels.push("A".repeat(60)); remaining -= 61; }
  labels.push("B".repeat(remaining)); return `MiXeD@${labels.join(".")}.invalid`;
};
const container = document.getElementById("root");
let root, props, received, successes, rejections;
const get = selector => container.querySelector(selector);
async function mount(overrides = {}, strict = false) {
  if (root) flushSync(() => root.unmount());
  received = []; successes = 0; rejections = [];
  props = { pending: false, error: null, onSubmit: async input => { received.push(input); return rejection; },
    onAuthenticated: () => { successes++; }, onRejected: error => { rejections.push(error); }, ...overrides };
  root = createRoot(container);
  flushSync(() => root.render(strict ? React.createElement(React.StrictMode, null, React.createElement(EmailLogin, props)) : React.createElement(EmailLogin, props)));
  await tick();
}
async function update(overrides) {
  props = { ...props, ...overrides }; flushSync(() => root.render(React.createElement(EmailLogin, props))); await tick();
}
async function field(name, value) {
  const input = get(`input[name=${name}]`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true })); await tick();
}
async function fill(identifier = "Synthetic@EXAMPLE.INVALID", password = "x") {
  await field("identifier", identifier); await field("password", password);
}
async function submit() { get("form").requestSubmit(); await tick(); }
async function scenario(name, run) {
  try { await run(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, message: error.message }); }
}

await scenario("Brain layout and disabled phone/registration actions render in a real DOM", async () => {
  await mount();
  assert(container.textContent.includes("连接全球市场，"), "Brain story missing");
  assert(get("input[type=email]").maxLength === 254, "email HTML bound");
  assert(get("input[name=password]").minLength === 1 && get("input[name=password]").maxLength === 72, "password HTML bounds");
  const phone = get('[role=tab][aria-selected=false]'); phone.click(); await tick();
  assert(phone.disabled && container.textContent.includes("手机号登录尚未配置"), "phone unavailable");
  assert(!get("input[type=tel]"), "phone unexpectedly activated");
  assert([...container.querySelectorAll("button")].filter(button => /立即注册|忘记密码/.test(button.textContent)).every(button => button.disabled), "registration activated");
});
await scenario("password field eye toggles visibility without changing credentials or submitting", async () => {
  await mount(); await fill();
  const password = get("input[name=password]");
  const toggle = get('button[aria-label="显示密码"]');
  assert(password.type === "password" && toggle.parentElement === password.parentElement, "eye not inside password field");
  toggle.click(); await tick();
  assert(password.type === "text" && password.value === "x" && toggle.getAttribute("aria-label") === "隐藏密码", "reveal failed");
  toggle.click(); await tick();
  assert(password.type === "password" && password.value === "x" && received.length === 0, "conceal submitted or changed password");
});
await scenario("published agreement can be read and must be checked before submission", async () => {
  const agreementUrl = "https://example.invalid/user-agreement";
  await mount({ agreementUrl }); await fill();
  const checkbox = get("input[type=checkbox]");
  const agreement = get(`a[href="${agreementUrl}"]`);
  assert(!checkbox.checked && checkbox.required && agreement.target === "_blank", "agreement link or default consent invalid");
  await submit();
  assert(received.length === 0 && document.activeElement === checkbox && checkbox.getAttribute("aria-invalid") === "true", "unchecked submission not blocked");
  checkbox.click(); await tick();
  assert(!checkbox.hasAttribute("aria-invalid"), "agreement error did not clear");
  await submit();
  assert(received.length === 1 && received[0].password === "x", "checked agreement did not permit login");
});
await scenario("unpublished agreement shows its status and preserves sign-in", async () => {
  await mount({ agreementUrl: null }); await fill();
  assert(get("input[type=checkbox]").disabled && container.textContent.includes("协议待发布"), "unpublished agreement is not identified");
  await submit();
  assert(received.length === 1, "unpublished agreement blocked sign-in");
});
for (const length of [121, 254]) await scenario(`${length}-character email submits fully lowercased through React input/submit events`, async () => {
  await mount(); const identifier = email(length); await fill(identifier); await submit();
  assert(received.length === 1 && received[0].identifier === identifier.toLowerCase(), "email truncated or not folded");
});
await scenario("255-character email is rejected and the real input receives error focus", async () => {
  await mount(); await fill(email(255)); await submit();
  assert(received.length === 0 && get("input[name=identifier]").getAttribute("aria-invalid") === "true", "overlong email sent");
  assert(document.activeElement === get("input[name=identifier]"), "identifier not focused");
});
await scenario("weak historical one-character and raw mixed/space passwords are preserved", async () => {
  for (const password of ["x", " ", " MiXeD "]) {
    await mount(); await fill(undefined, password); await submit();
    assert(received.length === 1 && received[0].password === password, "secret normalized or strength rejected");
  }
});
for (const [name, password] of [["ASCII", "a".repeat(72)], ["CJK", "旧".repeat(24)], ["emoji", "😀".repeat(18)]]) {
  await scenario(`${name} UTF-8 72 bytes accepted and 73 bytes blocked via actual React events`, async () => {
    await mount(); await fill(undefined, password); await submit();
    assert(received.length === 1 && received[0].password === password, "72-byte password rejected");
    await fill(undefined, password + "a"); await submit();
    assert(received.length === 1 && get("input[name=password]").getAttribute("aria-invalid") === "true", "73 bytes sent");
    assert(document.activeElement === get("input[name=password]"), "password not focused");
  });
}
await scenario("synchronous duplicate submits lock inputs and authenticate exactly once", async () => {
  const job = deferred(); await mount({ onSubmit: input => { received.push(input); return job.promise; } }); await fill();
  const form = get("form"); form.requestSubmit(); form.requestSubmit(); await tick();
  assert(received.length === 1 && get("button[type=submit]").disabled && get("input[name=password]").disabled, "duplicate or unlocked");
  job.resolve({ authenticated: true }); await tick(); await tick();
  assert(successes === 1 && rejections.length === 0 && get("input[name=password]").value === "", "valid result not accepted once");
});
await scenario("service rejection is sanitized, focused, and never authenticates", async () => {
  await mount(); await fill(); await submit();
  assert(successes === 0 && rejections.length === 1, "rejection authenticated");
  assert(!container.textContent.includes("DO-NOT-RENDER") && get('[role=alert]').textContent.includes("登录未完成"), "raw error rendered");
  assert(document.activeElement === get('[role=alert]') && get("input[name=password]").value === "", "rejection focus/secret");
});
await scenario("only strict authenticated true notifies success", async () => {
  for (const result of [null, {}, { authenticated: "true" }, { authenticated: 1 }]) {
    await mount({ onSubmit: async () => result }); await fill(); await submit();
    assert(successes === 0 && rejections.length === 0 && get('[role=alert]').textContent, "malformed result accepted");
  }
});
await scenario("transport exception recovers without exposing raw text", async () => {
  await mount({ onSubmit: async () => { throw new Error("DO-NOT-RENDER"); } }); await fill(); await submit();
  assert(successes === 0 && !get("button[type=submit]").disabled && get("input[name=password]").value === "", "exception recovery");
  assert(!container.textContent.includes("DO-NOT-RENDER"), "raw exception");
});
await scenario("unmounted component ignores a late real-result shape", async () => {
  const job = deferred(); await mount({ onSubmit: () => job.promise }); await fill(); await submit();
  flushSync(() => root.unmount()); root = null; job.resolve({ authenticated: true }); await tick();
  assert(successes === 0 && container.childElementCount === 0, "unmounted callback");
});
await scenario("host resetKey replaces the form and ignores old success without stale errors", async () => {
  const job = deferred(); await mount({ onSubmit: () => job.promise, resetKey: "first" }); await fill(); await submit();
  await update({ resetKey: "second" }); job.resolve({ authenticated: true }); await tick();
  assert(successes === 0 && get("input[name=password]").value === "" && get("input[name=identifier]").value === "", "scope retained credentials");
  assert(!get('[role=alert]').textContent, "stale error");
});
await scenario("transport replacement clears pending and ignores old rejection", async () => {
  const job = deferred(); await mount({ onSubmit: () => job.promise }); await fill(); await submit();
  await update({ onSubmit: async () => ({ authenticated: true }) }); job.resolve(rejection); await tick();
  assert(rejections.length === 0 && !get('[role=alert]').textContent && !get("button[type=submit]").disabled, "old rejection applied");
  await fill(); await submit(); assert(successes === 1, "new transport unusable");
});
await scenario("host error cancels old success while retaining the displayed rejection", async () => {
  const job = deferred(); await mount({ onSubmit: () => job.promise }); await fill(); await submit();
  await update({ error: rejection.error }); job.resolve({ authenticated: true }); await tick();
  assert(successes === 0 && get('[role=alert]').textContent.includes("登录未完成") && get("input[name=password]").value === "", "old success overrode host error");
});
await scenario("external pending blocks submission and suppresses success notification", async () => {
  const job = deferred(); await mount({ pending: true, onSubmit: input => { received.push(input); return job.promise; } });
  get("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await tick();
  assert(received.length === 0 && get("button[type=submit]").disabled, "host pending allowed submit");
  await update({ pending: false }); await fill(); await submit(); await update({ pending: true });
  job.resolve({ authenticated: true }); await tick();
  assert(successes === 0 && get("button[type=submit]").disabled && get("input[name=password]").value === "", "pending result accepted");
});
await scenario("replaced success callback does not receive the previous in-flight result", async () => {
  const job = deferred(); let replacement = 0; await mount({ onSubmit: () => job.promise }); await fill(); await submit();
  await update({ onAuthenticated: () => { replacement++; } }); job.resolve({ authenticated: true }); await tick();
  assert(successes === 0 && replacement === 0 && get("input[name=password]").value === "", "old result called new handler");
});
await scenario("React StrictMode effect replay still permits exactly one accepted result", async () => {
  await mount({ onSubmit: async () => ({ authenticated: true }) }, true); await fill(); await submit();
  assert(successes === 1 && get("input[name=password]").value === "", "StrictMode lifecycle");
});

window.__emailLoginResults = results;
document.body.dataset.testStatus = "done";
