import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { changeClientAccountStatusInTransaction, type ClientAccountStatusInput } from "./change-client-account-status";

const memberId = "c123456789012345678901234", operatorId = "c234567890123456789012345";
const namespace = "ai-itrade:test";
const input: ClientAccountStatusInput = { memberId, operatorId, namespace, target: "disabled", correlationId: "status-test-1" };
type Session = { id: string; memberId: string; namespace: string; status: string; deletedAt: Date | null; revokedAt: Date | null; revokeReason: string | null };

/** Transaction double only. It proves helper calls and predicates, never PostgreSQL locking/rollback. */
function fixture(options: { status?: string; verified?: boolean; email?: string | null; missing?: boolean; deleted?: boolean; relation?: "session" | "consent" | "verification" | "reset" | "foreign" | "deleted"; fail?: string } = {}) {
  const operations: string[] = [];
  const failure = new Error("Synthetic database failure");
  const member = { id: memberId, status: options.status ?? "active", email: options.email === undefined ? "synthetic@example.invalid" : options.email,
    emailVerifiedAt: options.verified === false ? null : new Date("2026-01-01Z"), tokenVersion: 7,
    passwordHash: "untouched-hash", passwordChangedAt: new Date("2025-01-01Z"), mobile: "+6590000000",
    mobileVerifiedAt: new Date("2025-01-02Z"), home: "enterprise-A", roles: ["user"], grants: ["read"], deletedAt: options.deleted ? new Date() : null };
  const session = (id: string, overrides: Partial<Session> = {}): Session => ({ id, memberId, namespace, status: "active", deletedAt: null, revokedAt: null, revokeReason: null, ...overrides });
  const sessions = [session("current-1"), session("current-2"), session("foreign", { namespace: "other:test" }), session("deleted", { deletedAt: new Date() }), session("revoked", { status: "revoked", revokeReason: "client_logout", revokedAt: new Date() }), session("other-member", { memberId: operatorId })];
  const audits: Prisma.AuditLogCreateArgs[] = [], updates: Prisma.MemberUserUpdateArgs[] = [], revocations: Prisma.ClientAuthSessionUpdateManyArgs[] = [];
  const before = structuredClone(member), sessionsBefore = structuredClone(sessions);
  const check = (phase: string) => { operations.push(phase); if (options.fail === phase) throw failure; };
  const tx = {
    $queryRaw: async (sql: TemplateStringsArray, ...values: unknown[]) => {
      check("lock");
      assert.equal(sql.join("?"), "SELECT id FROM public.member_user WHERE id=? FOR UPDATE");
      assert.deepEqual(values, [memberId]);
      return options.missing ? [] : [{ id: memberId }];
    },
    memberUser: {
      findFirst: async (query: Prisma.MemberUserFindFirstArgs) => {
        check("find"); assert.equal(operations[0], "lock");
        assert.deepEqual(query, { where: { id: memberId, deletedAt: null, OR: [
          { authSessions: { some: { namespace, deletedAt: null } } },
          { consentRecords: { some: { namespace, deletedAt: null } } },
          { authTokens: { some: { purpose: { in: [`client-email-verification:${namespace}`, `client-password-reset:${namespace}`] }, deletedAt: null } } },
        ] }, select: { id: true, status: true, email: true, emailVerifiedAt: true } });
        // Cases represent the exact query above: foreign/deleted relations do not establish scope.
        if (options.missing || member.deletedAt || options.relation === "foreign" || options.relation === "deleted") return null;
        return { id: member.id, status: member.status, email: member.email, emailVerifiedAt: member.emailVerifiedAt };
      },
      update: async (query: Prisma.MemberUserUpdateArgs) => {
        check("member"); updates.push(query); assert.deepEqual(query.where, { id: memberId });
        const incrementsVersion = Boolean(query.data.tokenVersion);
        if (query.data.status === "disabled") assert.deepEqual(query.data, { status: "disabled", tokenVersion: { increment: 1 } });
        else assert.deepEqual(query.data, { status: "active" });
        member.status = query.data.status as string;
        if (incrementsVersion) member.tokenVersion++;
        return { id: memberId };
      },
    },
    clientAuthSession: { updateMany: async (query: Prisma.ClientAuthSessionUpdateManyArgs) => {
      check("sessions"); revocations.push(query);
      assert.deepEqual(query.where, { memberId, namespace, deletedAt: null, status: "active" });
      assert.equal(query.data.status, "revoked"); assert.equal(query.data.revokeReason, "admin_account_disabled");
      assert.ok(query.data.revokedAt instanceof Date); assert.ok(Number.isFinite(query.data.revokedAt.getTime()));
      let count = 0;
      for (const row of sessions) if (row.memberId === memberId && row.namespace === namespace && !row.deletedAt && row.status === "active") {
        Object.assign(row, query.data); count++;
      }
      return { count };
    } },
    auditLog: { create: async (query: Prisma.AuditLogCreateArgs) => { check("audit"); audits.push(query); return { id: "synthetic-audit" }; } },
  } as unknown as Prisma.TransactionClient;
  return { tx, member, before, sessions, sessionsBefore, operations, updates, audits, revocations, failure };
}

test("disabling locks first, increments once, revokes only scoped active undeleted sessions, and writes a minimal trusted audit", async () => {
  const f = fixture();
  assert.deepEqual(await changeClientAccountStatusInTransaction(f.tx, input), { memberId, status: "disabled", changed: true, revokedSessions: 2 });
  assert.deepEqual(f.operations, ["lock", "find", "member", "sessions", "audit"]);
  assert.deepEqual(f.member, { ...f.before, status: "disabled", tokenVersion: 8 });
  assert.deepEqual(f.sessions.slice(2), f.sessionsBefore.slice(2));
  assert.deepEqual(f.audits, [{ data: { module: "client-auth", action: "admin_account_disabled", status: "success", resourceType: "member_auth", resourceId: memberId, userId: operatorId,
    path: "/api/admin/clients/status", method: "PATCH", requestSummary: { correlationId: "status-test-1", fields: ["status"] } } }]);
  assert.doesNotMatch(JSON.stringify(f.audits), /synthetic@example|untouched-hash|mobile|password|tokenVersion|roles|grants|enterprise-A/);
});

test("repeated disable changes neither version nor sessions, but retains a safe idempotent audit", async () => {
  const f = fixture(); await changeClientAccountStatusInTransaction(f.tx, input);
  assert.deepEqual(await changeClientAccountStatusInTransaction(f.tx, input), { memberId, status: "disabled", changed: false, revokedSessions: 0 });
  assert.equal(f.member.tokenVersion, 8); assert.equal(f.updates.length, 1); assert.equal(f.revocations.length, 1); assert.equal(f.audits.length, 2);
});

test("enable changes only status, preserves version and never restores sessions, verification, password, home, role or grants", async () => {
  const f = fixture({ status: "disabled" });
  assert.deepEqual(await changeClientAccountStatusInTransaction(f.tx, { ...input, target: "active", correlationId: undefined }), { memberId, status: "active", changed: true, revokedSessions: 0 });
  assert.deepEqual(f.member, { ...f.before, status: "active" }); assert.deepEqual(f.sessions, f.sessionsBefore);
  assert.deepEqual(f.operations, ["lock", "find", "member", "audit"]);
  assert.equal(f.audits[0].data.action, "admin_account_enabled");
  assert.deepEqual(f.audits[0].data.requestSummary, { correlationId: "unavailable", fields: ["status"] });
  const second = await changeClientAccountStatusInTransaction(f.tx, { ...input, target: "active" });
  assert.equal(second.changed, false); assert.equal(f.updates.length, 1);
});

for (const relation of ["session", "consent", "verification", "reset"] as const) test(`existing ${relation} association uses the frozen directory scope predicate`, async () => {
  const f = fixture({ relation }); assert.equal((await changeClientAccountStatusInTransaction(f.tx, input)).changed, true);
});

for (const options of [{ missing: true }, { deleted: true }, { relation: "foreign" as const }, { relation: "deleted" as const }]) test(`unknown/deleted/foreign scope returns 404: ${JSON.stringify(options)}`, async () => {
  const f = fixture(options); await assert.rejects(changeClientAccountStatusInTransaction(f.tx, input), NotFoundException);
  assert.deepEqual(f.operations, ["lock", "find"]); assert.deepEqual(f.member, f.before); assert.equal(f.audits.length, 0);
});

for (const status of ["pending_verification", "unknown"]) for (const target of ["active", "disabled"] as const) test(`${status} to ${target} returns 409 without writes`, async () => {
  const f = fixture({ status }); await assert.rejects(changeClientAccountStatusInTransaction(f.tx, { ...input, target }), ConflictException);
  assert.deepEqual(f.operations, ["lock", "find"]); assert.deepEqual(f.member, f.before);
});

for (const options of [{ status: "disabled", verified: false }, { status: "disabled", email: null }, { status: "active", verified: false }]) test(`enable requires actual verified email, including idempotent enable: ${JSON.stringify(options)}`, async () => {
  const f = fixture(options); await assert.rejects(changeClientAccountStatusInTransaction(f.tx, { ...input, target: "active" }), ConflictException);
  assert.deepEqual(f.operations, ["lock", "find"]); assert.deepEqual(f.member, f.before);
});

test("an active unverified member may be disabled without altering verification", async () => {
  const f = fixture({ verified: false }); await changeClientAccountStatusInTransaction(f.tx, input);
  assert.equal(f.member.emailVerifiedAt, null); assert.equal(f.member.status, "disabled");
});

test("invalid runtime input is rejected before any transaction access", async () => {
  for (const override of [{ memberId: "" }, { memberId: "x'; DROP TABLE member_user" }, { operatorId: "bad" }, { namespace: "" }, { namespace: "a\n:test" }, { namespace: "a".repeat(201) }, { target: "pending_verification" }, { correlationId: "bad\ncorrelation" }, { correlationId: "a".repeat(129) }]) {
    const f = fixture(); await assert.rejects(changeClientAccountStatusInTransaction(f.tx, { ...input, ...override } as ClientAccountStatusInput), BadRequestException); assert.deepEqual(f.operations, []);
  }
  const f = fixture(); await assert.rejects(changeClientAccountStatusInTransaction(f.tx, null as unknown as ClientAccountStatusInput), BadRequestException);
});

test("validated identifiers, namespace and target are captured before awaiting the member lock", async () => {
  const f = fixture(), mutable = { ...input };
  // An async lock yields even with this resolved transaction double.
  const operation = changeClientAccountStatusInTransaction(f.tx, mutable);
  Object.assign(mutable, { memberId: operatorId, namespace: "foreign:test", target: "active", operatorId: memberId, correlationId: "changed-correlation" });
  assert.deepEqual(await operation, { memberId, status: "disabled", changed: true, revokedSessions: 2 });
  assert.equal(f.audits[0].data.userId, operatorId);
  assert.deepEqual(f.audits[0].data.requestSummary, { correlationId: input.correlationId, fields: ["status"] });
});

for (const fail of ["lock", "find", "member", "sessions", "audit"]) test(`${fail} database exception propagates by identity for caller-owned rollback`, async () => {
  const f = fixture({ fail }); await assert.rejects(changeClientAccountStatusInTransaction(f.tx, input), error => error === f.failure);
  assert.equal(f.operations.at(-1), fail); assert.equal(f.audits.length, 0);
});
