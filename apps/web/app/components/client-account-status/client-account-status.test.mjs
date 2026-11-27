import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ transpileOnly: true, skipProject: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", esModuleInterop: true, target: "ES2022" } });
require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, key) => key }) }; };
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ClientAccountStatusControls, ClientAccountStatusView } = require("./client-account-status-controls.tsx");
const { AccountStatusModel, validAdministratorPassword } = require("./model.ts");
const member = { id: "member-A", nickname: "合成客户甲", status: "active", emailVerified: true };
const result = overrides => ({ memberId: member.id, status: "disabled", changed: true, revokedSessions: 2, ...overrides });
const props = overrides => ({ member, canManage: true, onSubmit: async () => result(), ...overrides });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const settle = () => new Promise(resolve => setImmediate(resolve));
function elements(node, type, found = []) {
  if (!node || typeof node !== "object") return found;
  if (Array.isArray(node)) { node.forEach(child => elements(child, type, found)); return found; }
  if (node.type === type) found.push(node);
  elements(node.props?.children, type, found); return found;
}
function harness(options = props()) {
  const model = new AccountStatusModel(options); model.activate();
  const viewProps = () => ({ member: options.member, canManage: options.canManage, model, id: "test-status" });
  const tree = () => ClientAccountStatusView(viewProps());
  const html = () => renderToStaticMarkup(React.createElement(ClientAccountStatusView, viewProps()));
  const field = () => elements(tree(), "input")[0];
  const change = value => field().props.onChange({ currentTarget: { value } });
  let prevented = 0;
  const submit = () => elements(tree(), "form")[0].props.onSubmit({ preventDefault() { prevented++; } });
  const configure = next => { options = next; model.configure(next); };
  return { model, tree, html, field, change, submit, configure, prevented: () => prevented };
}

test("real React SSR renders safe prehydration controls and no password without manage permission", () => {
  const render = options => renderToStaticMarkup(React.createElement(ClientAccountStatusControls, options));
  assert.equal(render(props({ canManage: false })), "");
  const html = render(props());
  assert.match(html, /当前管理员密码/); assert.match(html, /撤销当前项目会话/); assert.match(html, /其他项目的旧令牌失效/);
  assert.match(html, /<input[^>]*type="password"[^>]*disabled=""/); assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
  assert.doesNotMatch(html, /name="currentPassword"|action=/);
  const ids = [...html.matchAll(/<input[^>]*id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, 1); assert.ok(html.includes(`for="${ids[0]}"`));
});

for (const row of [{ ...member, status: "pending_verification" }, { ...member, status: "disabled", emailVerified: false }, { ...member, status: "unknown" }]) test(`React hides sensitive controls for unsupported state ${row.status}/${row.emailVerified}`, () => {
  const h = harness(props({ member: row })); assert.equal(h.field(), undefined); assert.equal(elements(h.tree(), "button").length, 0);
  assert.match(h.html(), /不能|不支持/); h.model.dispose();
});

test("React form events preserve the original administrator password, clear it on submit, prevent native submit and lock duplicate events", async () => {
  const job = deferred(), calls = [], completed = [];
  const h = harness(props({ onSubmit: data => { calls.push(data); return job.promise; }, onCompleted: data => completed.push(data) }));
  const secret = "  Synthetic-Admin-1  "; h.change(secret); assert.equal(h.field().props.value, secret);
  h.submit(); h.submit(); h.submit(); h.change("ignored-change");
  assert.equal(calls.length, 1); assert.deepEqual(calls[0], { memberId: member.id, target: "disabled", currentPassword: secret });
  assert.equal(h.prevented(), 3); assert.equal(h.field().props.value, ""); assert.equal(h.field().props.disabled, true);
  assert.match(h.html(), /aria-busy="true"/); assert.match(h.html(), /提交期间请勿切换客户账号/);
  job.resolve(result()); await settle();
  assert.deepEqual(completed, [result()]); assert.match(h.html(), /账号已停用，已撤销当前项目 2 个会话/);
  assert.equal(h.model.getSnapshot().password, ""); h.submit(); assert.equal(calls.length, 1); h.model.dispose();
});

test("UTF-8 limits are validated through React input/submit handlers without trimming", async () => {
  for (const [secret, valid] of [["", false], ["a".repeat(73), false], ["密".repeat(25), false], ["🙂".repeat(19), false], ["密".repeat(24), true], ["🙂".repeat(18), true], [" ", true], ["a".repeat(72), true]]) {
    let calls = 0, submitted;
    const h = harness(props({ onSubmit: async data => { calls++; submitted = data; return result(); } }));
    h.change(secret); h.submit(); await settle();
    assert.equal(calls, valid ? 1 : 0); assert.equal(h.field().props.value, "");
    if (valid) assert.equal(submitted.currentPassword, secret); else assert.match(h.html(), /UTF-8 不超过 72 字节/);
    h.model.dispose();
  }
  assert.equal(validAdministratorPassword("密".repeat(24)), true);
});

test("enable event emits active only for verified disabled member and explains that sessions/permissions are not restored", async () => {
  let submitted;
  const h = harness(props({ member: { ...member, status: "disabled" }, onSubmit: async data => { submitted = data; return result({ status: "active", revokedSessions: 0 }); } }));
  assert.match(h.html(), /不会恢复已撤销的当前项目会话、其他旧会话或权限/);
  h.change("Synthetic-Admin-1"); h.submit(); await settle();
  assert.equal(submitted.target, "active"); assert.match(h.html(), /账号已启用/); h.model.dispose();
});

test("permission absence also rejects direct state/event calls and exposes no password", async () => {
  let calls = 0; const h = harness(props({ canManage: false, onSubmit: async () => { calls++; return result(); } }));
  h.model.changePassword("Synthetic-Admin-1"); await h.model.submit(); assert.equal(calls, 0); assert.equal(h.html(), "");
  assert.equal(h.model.getSnapshot().password, ""); h.model.dispose();
});

test("rejected callbacks and synchronous exceptions use fixed safe text and permit retry without a retained secret", async () => {
  for (const onSubmit of [() => Promise.reject(new Error("SECRET-SERVICE-DETAIL")), () => { throw new Error("SECRET-SERVICE-DETAIL"); }]) {
    const h = harness(props({ onSubmit })); h.change("Synthetic-Admin-1"); h.submit(); await settle();
    assert.equal(h.model.getSnapshot().result, null); assert.equal(h.model.getSnapshot().pending, false);
    assert.equal(h.field().props.value, ""); assert.match(h.html(), /账号状态未能确认/); assert.doesNotMatch(h.html(), /SECRET|Synthetic-Admin-1/);
    h.configure(props()); h.change("retry"); h.submit(); await settle(); assert.match(h.html(), /账号已停用/); h.model.dispose();
  }
});

test("all response fields must match the current member/target and safe counts before completion", async () => {
  for (const response of [null, {}, result({ memberId: "member-B" }), result({ status: "active" }), result({ changed: "true" }), result({ revokedSessions: -1 }), result({ revokedSessions: 0.5 }), result({ revokedSessions: Number.MAX_SAFE_INTEGER + 1 }), result({ changed: false }), { reauthenticated: false }]) {
    let completed = 0;
    const h = harness(props({ onSubmit: async () => response, onCompleted: () => { completed++; } }));
    h.change("Synthetic-Admin-1"); h.submit(); await settle(); assert.equal(completed, 0); assert.equal(h.model.getSnapshot().result, null); assert.match(h.html(), /未能确认/); h.model.dispose();
  }
  let completed;
  const h = harness(props({ onSubmit: async () => ({ ...result({ changed: false, revokedSessions: 0 }), currentPassword: "extra-secret" }), onCompleted: data => { completed = data; } }));
  h.change("Synthetic-Admin-1"); h.submit(); await settle();
  assert.deepEqual(completed, result({ changed: false, revokedSessions: 0 })); assert.equal(Object.isFrozen(completed), true);
  assert.match(h.html(), /没有重复变更/); assert.doesNotMatch(h.html(), /extra-secret/); h.model.dispose();
});

test("enabling can never claim revoked sessions and completion callback rejection cannot show success", async () => {
  for (const overrides of [
    { member: { ...member, status: "disabled" }, onSubmit: async () => result({ status: "active", revokedSessions: 1 }) },
    { onCompleted: async () => { throw new Error("UNSAFE-COMPLETION-DETAIL"); } },
  ]) {
    const h = harness(props(overrides)); h.change("Synthetic-Admin-1"); h.submit(); await settle();
    assert.equal(h.model.getSnapshot().result, null); assert.match(h.html(), /未能确认/); assert.doesNotMatch(h.html(), /UNSAFE/); h.model.dispose();
  }
});

for (const outcome of ["resolve", "reject"]) test(`changing member while pending clears secrets and ignores late ${outcome} without completion`, async () => {
  const job = deferred(); let completed = 0;
  const base = props({ onSubmit: () => job.promise, onCompleted: () => { completed++; } });
  const h = harness(base); h.change("old-secret"); h.submit();
  const next = props({ member: { ...member, id: "member-B", nickname: "合成客户乙" } }); h.configure(next); h.change("new-secret");
  if (outcome === "resolve") job.resolve(result()); else job.reject(new Error("old-secret"));
  await settle(); assert.equal(completed, 0); assert.equal(h.field().props.value, "new-secret");
  assert.equal(h.model.getSnapshot().error, null); assert.equal(h.model.getSnapshot().result, null); assert.doesNotMatch(h.html(), /合成客户甲|old-secret/);
  h.model.dispose(); assert.equal(h.model.getSnapshot().password, "");
});

test("permission/state changes and model disposal invalidate pending completion; reactivation remains usable", async () => {
  for (const change of [h => h.configure(props({ canManage: false })), h => h.configure(props({ member: { ...member, status: "disabled" } })), h => h.configure(props({ member: { ...member, emailVerified: false } })), h => h.model.dispose()]) {
    const job = deferred(); let completed = 0;
    const h = harness(props({ onSubmit: () => job.promise, onCompleted: () => { completed++; } }));
    h.change("old-secret"); h.submit(); change(h); job.resolve(result()); await settle();
    assert.equal(completed, 0); assert.equal(h.model.getSnapshot().password, ""); assert.equal(h.model.getSnapshot().result, null); h.model.dispose();
  }
  const h = harness(); h.change("will-clear"); h.model.dispose(); h.model.activate(); h.change("fresh"); h.submit(); await settle(); assert.match(h.html(), /账号已停用/); h.model.dispose();
});

test("completion already in flight cannot update the next account on its own late resolution", async () => {
  const refresh = deferred(); const h = harness(props({ onCompleted: () => refresh.promise }));
  h.change("Synthetic-Admin-1"); h.submit(); await settle(); assert.equal(h.model.getSnapshot().pending, true);
  h.configure(props({ member: { ...member, id: "member-B" } })); refresh.resolve(); await settle();
  assert.equal(h.model.getSnapshot().result, null); assert.equal(h.model.getSnapshot().pending, false); h.model.dispose();
});

test("rendered wrapper uses distinct keys for member/status/verification/permission changes", () => {
  const initial = ClientAccountStatusControls(props());
  for (const overrides of [{ member: { ...member, id: "member-B" } }, { member: { ...member, status: "disabled" } }, { member: { ...member, emailVerified: false } }, { canManage: false }]) {
    assert.notEqual(ClientAccountStatusControls(props(overrides)).key, initial.key);
  }
});

test("component is transport-free and keeps credential values out of logs and storage", () => {
  for (const file of ["model.ts", "client-account-status-controls.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|localStorage|sessionStorage|document\.cookie|useRouter|console\.|exception\.message|error\.message/);
  }
});
