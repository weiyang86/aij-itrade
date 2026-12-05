import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { directory, privateJson } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { readSyntheticCredentials } from "./test-seed.mjs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { createB34Evidence, createB34Http } from "./b34-http-tools.mjs";

assert.deepEqual(process.argv.slice(2), ["--execute"]);
assert.equal(existsSync(".artifacts/itrade-test/B34/http-mail.json"), false, "Inspect original checkpoint before repeating mutations");
const { output, save } = createB34Evidence("mail");
const request = createB34Http(output.calls);
const accounts = readSyntheticCredentials();
const path = "/admin/plugins/ai-itrade/plugin-settings/email";
save();
try {
  await request("anonymous", path, 401);
  const administrator = accounts.admins[0];
  const login = await request("browser_login", "/auth/browser-login", 200, { method: "POST", browser: true,
    body: { username: administrator.username, password: administrator.password } });
  const cookie = login.cookie;
  assert.ok(cookie);
  const session = await request("browser_session", "/auth/session", 200, { cookie });
  const csrf = session.data.csrfToken;
  assert.equal(typeof csrf, "string");
  const initial = (await request("initial", path, 200, { cookie })).data;
  assert.equal(initial.externalVerification, "not_run");
  assert.equal(initial.credentials.username, false);
  assert.equal(initial.credentials.password, false);
  assert.equal(initial.settings.enabled, false);
  output.openingVersion = initial.version;
  const body = { settings: initial.settings, expectedVersion: initial.version };
  await request("missing_csrf", path, 403, { method: "PUT", cookie, body });
  await request("foreign_origin", path, 403, { method: "PUT", cookie, csrf, origin: "https://untrusted.invalid", body });
  const saved = (await request("save_disabled", path, 200, { method: "PUT", cookie, csrf, body })).data;
  assert.equal(saved.version, initial.version + 1);
  assert.ok(saved.auditLogId);
  const reread = (await request("read_saved", path, 200, { cookie })).data;
  assert.deepEqual(reread, saved);
  await request("stale", path, 409, { method: "PUT", cookie, csrf, body });
  await request("enable_without_credentials", path, 400, { method: "PUT", cookie, csrf,
    body: { expectedVersion: saved.version, settings: { enabled: true, host: "mail.example.com", port: 465, tlsMode: "implicit", from: "noreply@example.com", clientOrigin: "https://portal.example.com" } } });
  await request("foreign_scope", path, 400, { method: "PUT", cookie, csrf, body: { ...body, expectedVersion: saved.version, projectId: "foreign" } });
  await request("private_destination", path, 400, { method: "PUT", cookie, csrf, body: { expectedVersion: saved.version, settings: { ...saved.settings, host: "127.0.0.1" } } });
  await request("foreign_reference", path, 400, { method: "PUT", cookie, csrf, body: { expectedVersion: saved.version, settings: saved.settings, credentialRefs: { password: "env://AIJ_SECRET_OTHER_TEST_MAIL_PASSWORD" } } });
  const unauthorized = accounts.admins[2];
  const forbiddenLogin = await request("limited_login", "/auth/browser-login", 200, { method: "POST", browser: true,
    body: { username: unauthorized.username, password: unauthorized.password } });
  await request("no_config_permission", path, 403, { cookie: forbiddenLogin.cookie });
  const scoped = await createB16RootHttp();
  for (const key of ["notification.email.settings", "notification.email.usernameRef", "notification.email.passwordRef"]) {
    const rejected = await scoped.http({ actor: "admins.baseSupervisor", name: "b34_protected_" + key.split(".").at(-1), path: "/admin/scoped-configs/" + key + "/resolved" });
    assert.equal(rejected.status, 403);
  }
  output.calls.push(...scoped.calls);
  output.checks.push("Original Admin cookie/CSRF, config CAS/audit, disabled save/read and stale/credentials/scope/destination/reference/permission refusal; protected generic keys");
  const accountPath = resolve(directory, "B34-mail-account.json");
  assert.equal(existsSync(accountPath), false);
  const account = { email: "b34-" + randomUUID() + "@example.test", nickname: "B34 合成邮件验收", password: "B34a" + randomBytes(20).toString("hex"), createdAt: new Date().toISOString() };
  privateJson(accountPath, account, true);
  await request("register", "/client/auth/register", 202, { method: "POST", body: { email: account.email, nickname: account.nickname, password: account.password } });
  const supported = await request("request_mail", "/client/auth/email/verification/request", 202, { method: "POST", body: { email: account.email } });
  assert.deepEqual(supported.data, { accepted: true, delivery: { mode: "local_test", recipientSupported: true } });
  const unknown = await request("unknown_mailbox", "/client/auth/email/verification/request", 202, { method: "POST", body: { email: "b34-unknown-" + randomUUID() + "@example.test" } });
  assert.deepEqual(unknown.data, supported.data);
  const publicMailbox = await request("unsupported_public", "/client/auth/email/verification/request", 202, { method: "POST", body: { email: "b34-" + randomUUID() + "@qq.com" } });
  assert.deepEqual(publicMailbox.data, { accepted: true, delivery: { mode: "local_test", recipientSupported: false } });
  const messages = readdirSync(resolve(directory, "smtp/inbox")).filter(file => /^[a-f0-9-]{36}\.json$/.test(file))
    .map(file => ({ file, message: JSON.parse(readFileSync(resolve(directory, "smtp/inbox", file), "utf8")) }))
    .filter(entry => entry.message.envelope.rcptTo.some(recipient => recipient.address === account.email));
  assert.equal(messages.length, 1);
  const decoded = Buffer.from(messages[0].message.raw, "base64").toString("utf8").replace(/=\r?\n/g, "")
    .replace(/=([a-fA-F0-9]{2})/g, (_match, hex) => String.fromCharCode(parseInt(hex, 16)));
  const token = /http:\/\/127\.0\.0\.1:4775\/client\/verify-email#token=([A-Za-z0-9_-]{40,100})/.exec(decoded)?.[1];
  assert.ok(token);
  await request("confirm", "/client/auth/email/verification/confirm", 200, { method: "POST", body: { token } });
  await request("confirm_replay", "/client/auth/email/verification/confirm", 400, { method: "POST", body: { token } });
  const client = await request("verified_login", "/client/auth/login", 200, { method: "POST", body: { email: account.email, password: account.password } });
  const principal = await request("verified_me", "/client/auth/me", 200, { cookie: client.cookie });
  const membership = await withTestDatabase(database => database.query("SELECT count(*)::int AS count FROM public.client_workspace_membership WHERE member_id=$1 AND deleted_at IS NULL", [principal.data.id]));
  assert.equal(membership.rows[0].count, 0);
  output.receipt = { file: messages[0].file, receivedAt: messages[0].message.receivedAt, actualLocalSmtp: true };
  output.savedVersion = saved.version;
  output.checks.push("Actual synthetic register/local SMTP/one-time verify/login, equivalent unknown feedback, public recipient truthfully unsupported, no automatic Workspace");
  output.publicSmtpDelivery = "NOT_VERIFIED_NO_CREDENTIALS";
  output.status = "PASS";
  save();
  console.log(JSON.stringify({ status: output.status, calls: output.calls.length, checks: output.checks, publicSmtpDelivery: output.publicSmtpDelivery, newModelRequests: 0 }));
} catch (error) {
  output.status = "FAIL";
  output.error = error.message;
  save();
  throw error;
}
