import assert from "node:assert/strict";
import { test } from "node:test";
import { LocalTestSmtpNotificationProvider, LocalTestSmtpConfig, SmtpAuthResolver, SmtpMailMessage, SmtpTransportOptions,
  SMTP_TEST_CONFIGURATION_DENIED, SMTP_TEST_DELIVERY_FAILED, SMTP_TEST_MESSAGE_DENIED } from "./index";
import type { NotificationDeliveryContext } from "../notification-provider";

const config: LocalTestSmtpConfig = {
  nodeEnv: "test", appEnv: "test", projectId: "ai-itrade", host: "127.0.0.1", port: 4777,
  from: "noreply@example.test", recipientDomain: "example.test", clientOrigin: "http://127.0.0.1:4775"
};
const token = "synthetic_one_time_token_for_port_test_0123456789";
const pass = "synthetic-smtp-password-for-port-test";
const authInput = () => ({ purpose: "email_verification" as const, memberId: "member-test-1", email: "alice@example.test",
  token, expiresAt: new Date(Date.now() + 15 * 60 * 1000) });
const context = (): NotificationDeliveryContext => ({ projectId: "ai-itrade", messageId: "msg-test-1", recipientId: "member-test-1",
  recipientAddress: "alice@example.test", title: "Local notification", body: "Synthetic content", contentType: "text",
  attemptNo: 1, idempotencyKey: "smtp:test:one" });

function fixture(options: { config?: LocalTestSmtpConfig; resolve?: SmtpAuthResolver; result?: unknown; error?: unknown; closeError?: unknown } = {}) {
  const messages: SmtpMailMessage[] = [], transports: SmtpTransportOptions[] = [];
  let closed = 0, resolved = 0;
  const provider = new LocalTestSmtpNotificationProvider(options.config ?? config, transport => {
    transports.push(transport);
    return {
      async sendMail(message) {
        messages.push(message);
        if (options.error) throw options.error;
        return options.result === undefined ? { accepted: [message.to], rejected: [] } : options.result;
      },
      close() { closed++; if (options.closeError) throw options.closeError; }
    };
  }, options.resolve ?? (async () => { resolved++; return { user: "ai-itrade-test", pass }; }));
  return { provider, messages, transports, closed: () => closed, resolved: () => resolved };
}

test("email verification sends real mail fields to the injected port with the existing fragment route", async () => {
  const f = fixture(), input = authInput();
  const receipt = await f.provider.deliverClientAuth(input);
  assert.equal(f.messages.length, 1);
  const mail = f.messages[0];
  assert.equal(mail.from, "noreply@example.test");
  assert.equal(mail.to, input.email);
  assert.deepEqual(mail.envelope, { from: "noreply@example.test", to: [input.email] });
  assert.match(mail.subject, /邮箱验证/);
  assert.ok(mail.text?.includes(`http://127.0.0.1:4775/client/verify-email#token=${token}`));
  assert.ok(mail.text?.includes(input.expiresAt.toISOString()));
  assert.match(mail.text ?? "", /仅可使用一次/);
  assert.equal(mail.html, undefined);
  assert.match(mail.messageId, /^<[0-9a-f-]{36}@example\.test>$/);
  assert.match(receipt.providerMessageId, /^smtp-test:[0-9a-f-]{36}$/);
  assert.equal(JSON.stringify(receipt).includes(token), false);
  assert.equal(f.closed(), 1);
});

test("password reset uses its own existing route and purpose-specific text", async () => {
  const f = fixture();
  await f.provider.deliverClientAuth({ ...authInput(), purpose: "password_reset" });
  const mail = f.messages[0];
  assert.match(mail.subject, /密码重置/);
  const link = new URL((mail.text ?? "").split("\n\n")[1]);
  assert.equal(link.pathname, "/client/reset-password");
  assert.equal(link.search, "");
  assert.equal(link.hash, `#token=${token}`);
  assert.match(mail.text ?? "", /旧链接失效/);
});

test("legacy omitted auth purpose retains email-verification meaning", async () => {
  const f = fixture();
  await f.provider.deliverClientAuth({ ...authInput(), purpose: undefined });
  assert.match(f.messages[0].text ?? "", /\/client\/verify-email#token=/);
});

test("provider conforms to NotificationProvider and preserves text/html content", async () => {
  const f = fixture();
  assert.equal(f.provider.channelType, "email");
  assert.equal(f.provider.requiresSecretRef, true);
  await f.provider.deliver(context());
  await f.provider.deliver({ ...context(), contentType: "html", body: "<p>Local only</p>" });
  assert.equal(f.messages[0].text, "Synthetic content");
  assert.equal(f.messages[1].html, "<p>Local only</p>");
  assert.equal(f.messages[1].text, undefined);
  assert.equal(f.resolved(), 2);
  assert.equal(f.closed(), 2);
  assert.notEqual(f.messages[0].messageId, f.messages[1].messageId);
});

test("transport receives only pinned local options with logs, file access and URL access disabled", async () => {
  const f = fixture();
  await f.provider.deliverClientAuth(authInput());
  assert.deepEqual(f.transports[0], { host: "127.0.0.1", port: 4777, auth: { user: "ai-itrade-test", pass },
    secure: false, ignoreTLS: true, requireTLS: false, pool: false, logger: false, debug: false,
    disableFileAccess: true, disableUrlAccess: true, connectionTimeout: 5000, greetingTimeout: 5000,
    socketTimeout: 5000, name: "ai-itrade.example.test" });
  assert.equal(f.messages[0].disableFileAccess, true);
  assert.equal(f.messages[0].disableUrlAccess, true);
  assert.equal("attachments" in f.messages[0], false);
  assert.equal("headers" in f.messages[0], false);
});

for (const nodeEnv of ["test", "development"]) {
  test(`real runtime NODE_ENV=${nodeEnv} is allowed only under APP_ENV=test`, async () => {
    const f = fixture({ config: { ...config, nodeEnv } });
    await f.provider.deliverClientAuth(authInput());
    assert.equal(f.messages.length, 1);
  });
}

test("literal IPv6 loopback is allowed without DNS aliases", async () => {
  const f = fixture({ config: { ...config, host: "::1", clientOrigin: "http://[::1]:4775" } });
  await f.provider.deliverClientAuth(authInput());
  assert.equal(f.transports[0].host, "::1");
  assert.match(f.messages[0].text ?? "", /http:\/\/\[::1\]:4775\/client\/verify-email/);
});

const deniedConfigs: [string, Partial<LocalTestSmtpConfig> & Record<string, unknown>][] = [
  ["production node", { nodeEnv: "production" }], ["unknown node", { nodeEnv: "" }],
  ["development app", { appEnv: "development" }], ["production app", { appEnv: "production" }],
  ["other project", { projectId: "foundation" }], ["public SMTP", { host: "8.8.8.8" }],
  ["DNS hostname", { host: "localhost" }], ["alternate loopback", { host: "127.1.2.3" }],
  ["mapped IPv6", { host: "::ffff:127.0.0.1" }], ["SMTP URL", { host: "smtp://127.0.0.1:4777" }],
  ["host whitespace", { host: "127.0.0.1 " }], ["privileged port", { port: 25 }],
  ["invalid port", { port: 65536 }], ["fractional port", { port: 4777.1 }],
  ["public sender", { from: "noreply@example.com" }], ["sender injection", { from: "noreply@example.test\r\nBcc: x@example.com" }],
  ["public domain", { recipientDomain: "example.com" }], ["public client", { clientOrigin: "http://example.com:4775" }],
  ["client DNS", { clientOrigin: "http://localhost:4775" }], ["client userinfo", { clientOrigin: "http://user:pass@127.0.0.1:4775" }],
  ["client query", { clientOrigin: "http://127.0.0.1:4775?token=bad" }],
  ["client fragment", { clientOrigin: "http://127.0.0.1:4775#token=bad" }],
  ["client path", { clientOrigin: "http://127.0.0.1:4775/client" }],
  ["client trailing slash", { clientOrigin: "http://127.0.0.1:4775/" }],
  ["extra proxy", { proxy: "http://public.example" }], ["extra logger", { logger: true }],
  ["extra service", { service: "gmail" }], ["extra auth", { auth: { user: "bad", pass: "bad" } }]
];
for (const [name, changes] of deniedConfigs) {
  test(`configuration rejects ${name} before factory or secrets`, () => {
    let calls = 0;
    assert.throws(() => new LocalTestSmtpNotificationProvider({ ...config, ...changes }, () => {
      calls++; throw new Error("must not create transport");
    }, async () => { calls++; throw new Error("must not read secrets"); }), { message: SMTP_TEST_CONFIGURATION_DENIED });
    assert.equal(calls, 0);
  });
}

test("config snapshot cannot be changed to a relay after construction", async () => {
  const mutable = { ...config }, f = fixture({ config: mutable });
  mutable.host = "example.com"; mutable.from = "root@example.com"; mutable.clientOrigin = "http://example.com";
  await f.provider.deliverClientAuth(authInput());
  assert.equal(f.transports[0].host, "127.0.0.1");
  assert.equal(f.messages[0].from, "noreply@example.test");
  assert.match(f.messages[0].text ?? "", /http:\/\/127\.0\.0\.1:4775/);
});

for (const address of ["alice@example.com", "Alice@example.test", "a..b@example.test", "a@example.test,b@example.test",
  "Alice <alice@example.test>", "alice@example.test\r\nBcc: b@example.com", "alice@example.test\0", "a@sub.example.test", " a@example.test"]) {
  test(`recipient validation blocks unsafe mailbox ${JSON.stringify(address)}`, async () => {
    const f = fixture();
    await assert.rejects(f.provider.deliverClientAuth({ ...authInput(), email: address }), { message: SMTP_TEST_MESSAGE_DENIED });
    await assert.rejects(f.provider.deliver({ ...context(), recipientAddress: address }), { message: SMTP_TEST_MESSAGE_DENIED });
    assert.equal(f.resolved(), 0);
    assert.equal(f.messages.length, 0);
  });
}

for (const [name, changes] of [
  ["subject CRLF", { title: "title\r\nBcc: other@example.com" }], ["subject NUL", { title: "title\0" }],
  ["blank subject", { title: " " }], ["long subject", { title: "a".repeat(201) }],
  ["large UTF8 body", { body: "邮".repeat(23000) }], ["NUL body", { body: "abc\0" }],
  ["empty body", { body: "" }], ["second attempt", { attemptNo: 2 }], ["other project", { projectId: "other" }],
  ["identity injection", { recipientId: "member\r\nBcc:other" }], ["missing recipient", { recipientAddress: undefined }]
] as const) {
  test(`message refuses ${name} before IO`, async () => {
    const f = fixture();
    await assert.rejects(f.provider.deliver({ ...context(), ...changes }), { message: SMTP_TEST_MESSAGE_DENIED });
    assert.equal(f.resolved(), 0);
  });
}

test("invalid auth input, tokens and expiry cannot reach secrets or the port", async () => {
  const f = fixture();
  for (const input of [
    { ...authInput(), token: "short" }, { ...authInput(), token: token + "\r\n" },
    { ...authInput(), expiresAt: new Date(0) }, { ...authInput(), expiresAt: new Date(Number.NaN) },
    { ...authInput(), expiresAt: new Date(Date.now() + 31 * 60 * 1000) }, { ...authInput(), memberId: "member\0" }
  ]) await assert.rejects(f.provider.deliverClientAuth(input), { message: SMTP_TEST_MESSAGE_DENIED });
  await assert.rejects(f.provider.deliverClientAuth({ ...authInput(), purpose: "sms" } as never), { message: SMTP_TEST_MESSAGE_DENIED });
  assert.equal(f.resolved(), 0);
  assert.equal(f.messages.length, 0);
});

test("untrusted server metadata and response are never returned", async () => {
  const f = fixture({ result: { accepted: ["alice@example.test"], rejected: [], messageId: token, response: pass, other: token } });
  const receipt = await f.provider.deliverClientAuth(authInput());
  assert.deepEqual(Object.keys(receipt), ["providerMessageId"]);
  assert.equal(JSON.stringify(receipt).includes(token), false);
  assert.equal(JSON.stringify(receipt).includes(pass), false);
});

for (const result of [null, {}, { accepted: [], rejected: [] }, { accepted: ["other@example.test"], rejected: [] },
  { accepted: ["alice@example.test", "other@example.test"], rejected: [] },
  { accepted: ["alice@example.test"], rejected: ["bad@example.test"] },
  { accepted: ["alice@example.test"], rejected: [], pending: ["alice@example.test"] }]) {
  test(`missing or partial SMTP acceptance fails closed: ${JSON.stringify(result)}`, async () => {
    const f = fixture({ result });
    await assert.rejects(f.provider.deliverClientAuth(authInput()), { message: SMTP_TEST_DELIVERY_FAILED });
    assert.equal(f.closed(), 1);
  });
}

test("transport, credential and cleanup errors never disclose credentials or token and never log", async t => {
  const logs: unknown[][] = [];
  for (const method of ["log", "error", "warn", "info", "debug"] as const) t.mock.method(console, method, (...args: unknown[]) => { logs.push(args); });
  const original = Object.assign(new Error(`AUTH ${pass} email token ${token}`), { response: pass, token });
  for (const f of [fixture({ error: original }), fixture({ resolve: async () => { throw original; } })]) {
    await assert.rejects(f.provider.deliverClientAuth(authInput()), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, SMTP_TEST_DELIVERY_FAILED);
      assert.equal("cause" in error, false);
      assert.equal(JSON.stringify(error).includes(pass), false);
      assert.equal(String(error.stack).includes(token), false);
      assert.equal((error as Error & { runtimeRetryable: boolean }).runtimeRetryable, false);
      return true;
    });
  }
  const cleanup = fixture({ closeError: original });
  await cleanup.provider.deliverClientAuth(authInput());
  assert.equal(cleanup.closed(), 1);
  assert.deepEqual(logs, []);
});

test("factory failures are sanitized", async () => {
  const provider = new LocalTestSmtpNotificationProvider(config, () => { throw new Error(pass + token); }, async () => ({ user: "ai-itrade-test", pass }));
  await assert.rejects(provider.deliverClientAuth(authInput()), { message: SMTP_TEST_DELIVERY_FAILED });
});

test("invalid resolved credentials fail before transport construction", async () => {
  for (const auth of [{ user: "public-user", pass }, { user: "ai-itrade-test", pass: "short" },
    { user: "ai-itrade-test", pass: pass + "\r\n" }, { user: "ai-itrade-test", pass, proxy: "http://public.example" }]) {
    const f = fixture({ resolve: async () => auth });
    await assert.rejects(f.provider.deliverClientAuth(authInput()), { message: SMTP_TEST_DELIVERY_FAILED });
    assert.equal(f.transports.length, 0);
  }
});

test("credential timeout cannot start a late SMTP side effect", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let resolveAuth!: (value: { user: string; pass: string }) => void;
  const f = fixture({ resolve: () => new Promise(resolve => { resolveAuth = resolve; }) });
  const result = assert.rejects(f.provider.deliverClientAuth(authInput()), { message: SMTP_TEST_DELIVERY_FAILED });
  t.mock.timers.tick(10_000);
  await result;
  resolveAuth({ user: "ai-itrade-test", pass });
  await Promise.resolve();
  assert.equal(f.transports.length, 0);
});

test("SMTP deadline closes the transport and reports unknown acceptance as failure without retry", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let closed = 0, sent = 0;
  const provider = new LocalTestSmtpNotificationProvider(config, () => ({
    sendMail() { sent++; return new Promise(() => {}); }, close() { closed++; }
  }), async () => ({ user: "ai-itrade-test", pass }));
  const result = assert.rejects(provider.deliverClientAuth(authInput()), { message: SMTP_TEST_DELIVERY_FAILED });
  for (let index = 0; index < 5; index++) await Promise.resolve();
  assert.equal(sent, 1);
  t.mock.timers.tick(10_000);
  await result;
  assert.equal(closed, 1);
  assert.equal(sent, 1);
});
