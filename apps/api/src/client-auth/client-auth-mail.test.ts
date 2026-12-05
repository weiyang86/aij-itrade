import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { PrismaService } from "../prisma/prisma.service";
import type { SecretRefPort } from "../secret-center/secret-ref";
import { ClientAuthNotificationAdapter, type ClientEmailDeliveryCapability } from "./client-auth-notification.adapter";
import { ClientAuthService } from "./client-auth.service";

const context = { ip: "127.0.0.1", userAgent: "isolated-test", correlationId: "b34-mail-test" };
const previous = { ...process.env };
test.after(() => { for (const key of Object.keys(process.env)) delete process.env[key]; Object.assign(process.env, previous); });
process.env.DATABASE_ENABLED = "false";
process.env.CLIENT_AUTH_RATE_LIMIT_SECRET = "synthetic-rate-value-for-isolated-owner-test";
process.env.CLIENT_AUTH_TOKEN_SECRET = "synthetic-token-value-for-isolated-owner-test";

function fixture(memberExists: boolean, capability: ClientEmailDeliveryCapability, failure = false) {
  const tokens: Record<string, unknown>[] = [], revocations: unknown[] = [];
  let deliveries = 0;
  const transaction = {
    $executeRaw: async () => 1,
    memberUser: { findFirst: async () => memberExists ? { id: "member-A", email: "customer@qq.com" } : null },
    clientAuthRateBucket: { findUnique: async () => null, upsert: async () => ({}) },
    clientAuthOneTimeToken: { updateMany: async (value: unknown) => { revocations.push(value); return { count: 1 }; }, create: async ({ data }: { data: Record<string, unknown> }) => { tokens.push(data); return data; } },
    auditLog: { create: async () => ({ id: "audit-A" }) }
  };
  const prisma = { readiness: async () => ({ ready: true }), $transaction: async (work: (value: typeof transaction) => Promise<unknown>) => work(transaction),
    memberUser: transaction.memberUser, clientAuthOneTimeToken: transaction.clientAuthOneTimeToken } as unknown as PrismaService;
  const notifications = { capability: async () => capability, async deliver() { deliveries += 1; if (failure) throw new Error("PRIVATE SMTP failure"); return "accepted"; } } as unknown as ClientAuthNotificationAdapter;
  const service = new ClientAuthService(prisma, new JwtService(), new ConfigService({ namespace: "isolated:test" }), notifications);
  return { service, tokens, revocations, deliveries: () => deliveries };
}
test("verification capability is identical for unknown and existing identities, including SMTP failure", async () => {
  for (const capability of [{ mode: "local_test", recipientSupported: false }, { mode: "unavailable", recipientSupported: false }, { mode: "smtp", recipientSupported: true }] as const) {
    const unknown = fixture(false, capability), existing = fixture(true, capability), failed = fixture(true, capability, true);
    const response = await unknown.service.requestEmailVerification({ email: "customer@qq.com" }, context);
    assert.deepEqual(await existing.service.requestEmailVerification({ email: "customer@qq.com" }, context), response);
    assert.deepEqual(await failed.service.requestEmailVerification({ email: "customer@qq.com" }, context), response);
    assert.deepEqual(response, { accepted: true, delivery: capability });
    assert.equal(unknown.tokens.length, 0);
    if (!capability.recipientSupported) { assert.equal(existing.tokens.length, 0); assert.equal(existing.deliveries(), 0); }
    else {
      assert.equal(existing.tokens.length, 1); assert.equal(existing.deliveries(), 1); assert.equal(failed.deliveries(), 1);
      assert.equal(failed.revocations.length, 2); assert.equal("token" in existing.tokens[0], false); assert.equal(typeof existing.tokens[0].tokenHash, "string");
    }
  }
});
test("local SMTP advertises example.test only; missing configuration cannot imply public delivery", async () => {
  Object.assign(process.env, { CLIENT_AUTH_NOTIFICATION_ADAPTER: "local-smtp", NODE_ENV: "test", APP_ENV: "test", PROJECT_ID: "ai-itrade",
    AIJ_TEST_SMTP_SECRET_REF: "env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD", AIJ_TEST_SMTP_USER: "ai-itrade-test",
    AIJ_TEST_SMTP_HOST: "127.0.0.1", AIJ_TEST_SMTP_PORT: "4777", WEB_URL: "http://127.0.0.1:4775" });
  const adapter = new ClientAuthNotificationAdapter({} as SecretRefPort);
  assert.deepEqual(await adapter.capability("customer@qq.com"), { mode: "local_test", recipientSupported: false });
  assert.deepEqual(await adapter.capability("customer@example.test"), { mode: "local_test", recipientSupported: true });
  process.env.CLIENT_AUTH_NOTIFICATION_ADAPTER = "smtp";
  assert.deepEqual(await new ClientAuthNotificationAdapter().capability("customer@qq.com"), { mode: "unavailable", recipientSupported: false });
});
