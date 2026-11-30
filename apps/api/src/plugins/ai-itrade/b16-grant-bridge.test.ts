import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { AuthService } from "../../auth/auth.service";
import type { AdminRequest, AdminSessionClaims } from "../../auth/auth.types";
import { AdminWorkspaceAccessService } from "../../client-workspaces/admin-workspace-access.service";
import { AdminWorkspaceGrantsService } from "../../client-workspaces/admin-workspace-grants.service";
import { adminWorkspaceGrantVersion } from "../../client-workspaces/admin-workspace-grants.helpers";
import { PermissionsService } from "../../rbac/permissions.service";
import { ITradeAdminAccessReviewOwner } from "./admin-access-review-owner.bridge";

const claims: AdminSessionClaims = { sub: "11111111-1111-4111-8111-111111111111", sessionId: "original-session", tokenVersion: 1, transport: "bearer" };
const target = "22222222-2222-4222-8222-222222222222";
const request = { user: { id: claims.sub }, adminSession: claims, correlationId: "b16-target-test" } as AdminRequest;
function fixture() {
  const state = { mapped: true, failAudit: false, expired: false, commits: 0, rollbacks: 0, writes: [] as string[], calls: [] as string[] };
  type Grant = { id: string; namespace: string; projectId: string; workspaceId: string; sysUserId: string;
    mode: string; status: string; createdAt: Date; updatedAt: Date; deletedAt: Date | null };
  let grant: Grant | null = null;
  const tx = {
    $executeRaw: async () => 1,
    $queryRaw: async (q: TemplateStringsArray | { text: string }) => {
      const text = Array.isArray(q) ? q.join("") : (q as { text: string }).text;
      if (text.includes("current_database")) return [{ database: "ai_itrade_test", user: "ai_itrade_test" }];
      return state.mapped ? [{ id: "enterprise-A", workspace_id: "workspace-A" }] : [];
    },
    sysUser: { findFirst: async () => ({ id: target }), findUniqueOrThrow: async () => ({ id: target, username: "target", realName: "Target",
      status: "active", isSuperAdmin: false, tokenVersion: 1, deletedAt: null }) },
    adminAuthSession: { findUniqueOrThrow: async () => ({ expiresAt: new Date(Date.now() + 900000) }) },
    adminWorkspaceGrant: {
      findUnique: async () => grant,
      findFirst: async () => ({ id: "manage", namespace: "ai-itrade:test", projectId: "project-A", workspaceId: "workspace-A", sysUserId: claims.sub,
        mode: "manage", status: "active", deletedAt: null, createdAt: new Date(0), updatedAt: new Date(0) }),
      create: async ({ data }: { data: Omit<Grant, "id" | "createdAt" | "updatedAt" | "deletedAt"> }) => {
        state.writes.push("original-grant"); return grant = { ...data, id: "original-grant", createdAt: new Date(), updatedAt: new Date(), deletedAt: null };
      },
      update: async ({ data }: { data: Partial<Grant> }) => { state.writes.push("original-revoke"); return grant = { ...grant!, ...data }; },
    },
    auditLog: { findFirst: async () => null, create: async () => { state.calls.push("audit");
      if (state.failAudit) throw new Error("synthetic audit failure"); state.writes.push("original-audit"); } },
  };
  const auth = { assertSessionsInTransaction: async () => { state.calls.push("final-participants"); if (state.expired) throw new UnauthorizedException(); } };
  const access = {
    scope: () => ({ mode: { in: ["read", "manage"] } }),
    assertInTransaction: async () => { state.calls.push("original-access"); return { projectId: "project-A", canManage: true }; },
    run: async (_c: unknown, _w: unknown, _write: unknown, operation: (tx: unknown, scope: unknown) => Promise<unknown>, _required: unknown, beforeCommit?: (tx: unknown) => Promise<void>) => {
      const prior = structuredClone(grant), writes = [...state.writes];
      try { const value = await operation(tx, { projectId: "project-A", canManage: true });
        state.calls.push("original-actor-final"); if (beforeCommit) await beforeCommit(tx); state.commits++; return value;
      } catch (e) { grant = prior; state.writes = writes; state.rollbacks++; throw e; }
    },
  };
  const permissions = { resolveInTransaction: async () => ({ effectivePermissions: ["original-permission"] }),
    authorizeInTransaction: async () => ({ roles: ["original-role"], permissions: ["original-permission"], effectivePermissions: ["original-permission"] }) };
  const config = { getOrThrow: () => "ai-itrade:test", get: () => "test" };
  const owner = new ITradeAdminAccessReviewOwner({ auditLog: tx.auditLog } as never, { get: (token: unknown) => {
    if (token === AuthService) return auth; if (token === PermissionsService) return permissions; throw new Error("Unexpected owner");
  } } as never, config as never, { assertEnabledInTransaction: async () => { state.calls.push("plugin"); } } as never, {} as never);
  (owner as unknown as { original: unknown }).original = access;
  return { owner, state, tx, access, grant: () => grant, setGrant: (value: Grant | null) => { grant = value; }, config };
}
test("reviewed original writer requires a live internal decision context; no public-body substitute", async () => {
  const f = fixture();
  await assert.rejects(f.owner.originalGrantWriter().applyReviewedReadInTransaction(f.tx as never, {
    projectId: "project-A", workspaceId: "workspace-A", targetSysUserId: target, namespace: "ai-itrade:test", claims, correlationId: "target",
  }), ForbiddenException);
  assert.deepEqual(f.state.writes, []);
});
test("original direct AI-iTrade grant expansion is denied, while original CAS revoke remains immediately available", async () => {
  const f = fixture(), writer = f.owner.originalGrantWriter();
  for (const mode of ["read", "manage"] as const) await assert.rejects(writer.update(claims, "workspace-A", target, { mode, expectedVersion: null }), ForbiddenException);
  assert.equal(f.grant(), null); assert.ok(f.state.writes.every(w => w === "original-audit"));
  assert.equal(f.state.writes.length, 2, "Each rejected expansion leaves one separately authorized original audit");
  f.setGrant({ id: "original-grant", namespace: "ai-itrade:test", projectId: "project-A", workspaceId: "workspace-A", sysUserId: target,
    mode: "read", status: "active", deletedAt: null, createdAt: new Date(0), updatedAt: new Date(0) });
  const version = adminWorkspaceGrantVersion(f.grant()!);
  const revoked = await writer.update(claims, "workspace-A", target, { mode: null, expectedVersion: version });
  assert.equal(revoked?.status, "revoked"); assert.equal(f.grant()?.status, "suspended");
  await assert.rejects(writer.update(claims, "workspace-A", target, { mode: "read", expectedVersion: revoked!.version }), ForbiddenException);
  assert.equal(f.grant()?.status, "suspended");
});
test("non-iTrade original grant contract is preserved", async () => {
  const f = fixture(); f.state.mapped = false;
  const created = await f.owner.originalGrantWriter().update(claims, "workspace-other", target, { mode: "read", expectedVersion: null });
  assert.equal(created?.mode, "read"); assert.equal(created?.status, "active");
});
test("metadata, grant and original audits roll back together when success audit fails", async () => {
  const f = fixture(); f.state.failAudit = true;
  await assert.rejects(f.owner.run(request, "decision", { enterpriseId: "enterprise-A" }, async scope => {
    const s = await f.owner.snapshot(scope, target);
    return f.owner.applyRead(scope, target, s);
  }));
  assert.equal(f.grant(), null); assert.deepEqual(f.state.writes, []); assert.equal(f.state.commits, 0);
});
test("registered source rechecks run both before and after audit; final batch clock is last", async () => {
  const f = fixture(); let sources = 0;
  await f.owner.run(request, "decision", { enterpriseId: "enterprise-A" }, async scope => {
    scope.registerFinalCheck(async () => { sources++; f.state.calls.push("source-check"); }); return "saved";
  });
  assert.equal(sources, 2); assert.equal(f.state.calls.at(-1), "final-participants");
  assert.ok(f.state.calls.indexOf("audit") < f.state.calls.lastIndexOf("source-check"));
});
test("expiry during final source await refuses commit after success audit", async () => {
  const f = fixture(); let checks = 0;
  await assert.rejects(f.owner.run(request, "decision", { enterpriseId: "enterprise-A" }, async scope => {
    scope.registerFinalCheck(async () => { if (++checks === 2) f.state.expired = true; }); return "no";
  }), UnauthorizedException);
  assert.equal(f.state.commits, 0); assert.equal(f.state.rollbacks, 1); assert.deepEqual(f.state.writes, ["original-audit"]); // failed audit outside rolled-back transaction
});
test("original Auth batch clock checks all participants together and rejects a last-await expiry", async () => {
  const auth = new AuthService({} as never, {} as never, { getOrThrow: () => "ai-itrade:test" } as never);
  const calls: string[] = [];
  auth.assertSessionInTransaction = async () => { calls.push("individual"); };
  const tx = { $queryRaw: async (sql: { text: string; values: unknown[] }) => {
    calls.push("batch"); assert.ok(sql.text.includes("clock_timestamp()"));
    assert.ok(sql.text.includes("p.token_version=u.token_version")); assert.ok(sql.values.includes("ai-itrade:test")); return [];
  } };
  await assert.rejects(auth.assertSessionsInTransaction(tx as never, [claims, { ...claims, sub: target, sessionId: "other-session" }]), UnauthorizedException);
  assert.deepEqual(calls, ["individual", "individual", "batch"]);
});
test("synthetic preparation rejects a non-test target before any grant write", async () => {
  const f = fixture(); const owner = new AdminWorkspaceGrantsService({} as AdminWorkspaceAccessService, { get: () => "production" } as never, {} as never);
  await assert.rejects(owner.initializeB16SyntheticMaintainer(f.tx as never, { projectId: "project-A", workspaceId: "workspace-A", sysUserId: target,
    namespace: "ai-itrade:test", correlationId: "test" }), ForbiddenException);
  assert.equal(f.grant(), null); assert.deepEqual(f.state.writes, []);
});
