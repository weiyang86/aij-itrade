import assert from "node:assert/strict";
import test from "node:test";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { SecretRefPort } from "../../../secret-center/secret-ref";
import { ConfiguredSmtpNotificationProvider, SMTP_ADMISSION_DENIED, SMTP_OUTCOME_UNKNOWN, type PublicMailLookup } from "./configured-smtp-notification-provider";
import { defaultEmailSettings, parseEmailSettings } from "./configured-smtp.policy";
import type { NotificationEmailConfiguration } from "./email-configuration.port";
import type { ClientAuthSmtpDelivery, SmtpMailMessage } from "./smtp-contract";

const configuration = (): NotificationEmailConfiguration => ({ settings: { enabled: true, host: "smtp.example.com", port: 465, tlsMode: "implicit",
  from: "noreply@example.com", clientOrigin: "https://trade.example.com" }, usernameRef: "env://AIJ_SECRET_AI_ITRADE_TEST_MAIL_USER", passwordRef: "env://AIJ_SECRET_AI_ITRADE_TEST_MAIL_PASSWORD" });
const message = (): ClientAuthSmtpDelivery => ({ memberId: "member-A", email: "customer@qq.com", purpose: "email_verification", token: "T".repeat(43), expiresAt: new Date(Date.now() + 60_000) });
function fixture(options: { lookup?: PublicMailLookup; send?: (mail: SmtpMailMessage) => Promise<unknown>; resolve?: () => Promise<string>; deadline?: number; config?: NotificationEmailConfiguration } = {}) {
  const resolved: string[] = [], transports: SMTPTransport.Options[] = [], sent: SmtpMailMessage[] = [];
  let closed = 0;
  const secrets = { async resolveTrustedForPlugin(plugin: string, reference: string) {
    assert.equal(plugin, "aij-notification"); resolved.push(reference); return options.resolve ? options.resolve() : "SYNTHETIC-CREDENTIAL";
  } } as SecretRefPort;
  const provider = new ConfiguredSmtpNotificationProvider(options.config ?? configuration(), secrets, transport => {
    transports.push(transport);
    return { async sendMail(mail) { sent.push(mail); return options.send ? options.send(mail) : { accepted: [mail.to], rejected: [] }; }, close() { closed += 1; } };
  }, options.lookup ?? (async () => [{ address: "93.184.216.34", family: 4 }]), options.deadline ?? 1000);
  return { provider, resolved, transports, sent, closed: () => closed };
}
test("SMTP owner sends once with pinned public address, verified TLS, explicit envelope and fragment-only token", async () => {
  const harness = fixture();
  const receipt = await harness.provider.deliverClientAuth(message());
  assert.match(receipt.providerMessageId, /^smtp:[0-9a-f-]{36}$/);
  const transport = harness.transports[0], mail = harness.sent[0];
  assert.equal(transport.host, "93.184.216.34"); assert.equal(transport.secure, true); assert.equal(transport.requireTLS, true); assert.equal(transport.ignoreTLS, false);
  assert.deepEqual(transport.tls, { rejectUnauthorized: true, minVersion: "TLSv1.2", servername: "smtp.example.com" });
  for (const key of ["logger", "debug", "pool"] as const) assert.equal(transport[key], false);
  assert.equal(transport.disableFileAccess, true); assert.equal(transport.disableUrlAccess, true);
  assert.deepEqual(mail.envelope, { from: "noreply@example.com", to: ["customer@qq.com"] });
  assert.match(mail.text!, /https:\/\/trade.example.com\/client\/verify-email#token=T{43}/);
  assert.doesNotMatch(mail.text!, /\?token=|SYNTHETIC/); assert.equal(harness.sent.length, 1); assert.equal(harness.closed(), 1);
});
test("STARTTLS is mandatory on 587 and password reset uses the original reset path", async () => {
  const config: NotificationEmailConfiguration = { ...configuration(), settings: { ...configuration().settings, port: 587, tlsMode: "starttls" } };
  const harness = fixture({ config });
  await harness.provider.deliverClientAuth({ ...message(), purpose: "password_reset" });
  assert.equal(harness.transports[0].secure, false); assert.equal(harness.transports[0].requireTLS, true);
  assert.match(harness.sent[0].text!, /\/client\/reset-password#token=/);
});
test("IP literals, private or mixed DNS, bad domains, URL credentials, plaintext ports and header injection refuse before credentials or send", async () => {
  assert.deepEqual(parseEmailSettings(defaultEmailSettings()), defaultEmailSettings());
  for (const patch of [{ host: "127.0.0.1" }, { host: "localhost" }, { host: "smtp.example.test" }, { port: 25 }, { tlsMode: "starttls" },
    { from: "noreply@example.com\r\nBcc: other@qq.com" }, { clientOrigin: "http://trade.example.com" },
    { clientOrigin: "https://user:pass@trade.example.com" }, { clientOrigin: "https://trade.example.com/path" }, { clientOrigin: "https://trade.example.com?token=SECRET" }]) {
    assert.throws(() => parseEmailSettings({ ...configuration().settings, ...patch }));
  }
  for (const addresses of [[{ address: "127.0.0.1", family: 4 }], [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }], []]) {
    const harness = fixture({ lookup: async () => addresses });
    await assert.rejects(harness.provider.deliverClientAuth(message()), { message: SMTP_ADMISSION_DENIED, runtimeRetryable: false });
    assert.equal(harness.resolved.length, 0); assert.equal(harness.sent.length, 0);
  }
  for (const email of ["victim@qq.com,other@qq.com", "Name <victim@qq.com>", "victim@qq.com\r\nBcc:other@qq.com", "victim@localhost", "a..b@qq.com"]) {
    const harness = fixture(); await assert.rejects(harness.provider.deliverClientAuth({ ...message(), email })); assert.equal(harness.resolved.length, 0);
  }
});
test("ambiguous errors and malformed acceptance never replay or expose provider response/credentials/token", async () => {
  for (const send of [async () => { throw new Error("AUTH SYNTHETIC-CREDENTIAL token=PRIVATE"); },
    async () => ({ accepted: ["other@qq.com"], rejected: [] }), async () => ({ accepted: ["customer@qq.com"], rejected: [], pending: ["customer@qq.com"] })]) {
    const harness = fixture({ send });
    await assert.rejects(harness.provider.deliverClientAuth(message()), error => {
      assert.equal((error as Error).message, SMTP_OUTCOME_UNKNOWN); assert.equal("cause" in (error as object), false);
      assert.equal((error as { runtimeRetryable: boolean }).runtimeRetryable, false); return true;
    });
    assert.equal(harness.sent.length, 1); assert.equal(harness.closed(), 1);
  }
});
test("timeouts bound DNS/secret resolution and ambiguous send; late secret resolution cannot start a send", async () => {
  let release: ((value: string) => void) | undefined;
  const slow = new Promise<string>(resolve => { release = resolve; });
  const harness = fixture({ resolve: () => slow, deadline: 10 });
  await assert.rejects(harness.provider.deliverClientAuth(message()), { message: SMTP_ADMISSION_DENIED });
  release!("SYNTHETIC-CREDENTIAL"); await new Promise(resolve => setImmediate(resolve)); assert.equal(harness.sent.length, 0);
  const pending = fixture({ send: () => new Promise(() => undefined), deadline: 10 });
  await assert.rejects(pending.provider.deliverClientAuth(message()), { message: SMTP_OUTCOME_UNKNOWN });
  assert.equal(pending.sent.length, 1); assert.equal(pending.closed(), 1);
});
