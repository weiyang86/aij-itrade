import assert from "node:assert/strict";
import { test } from "node:test";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../../prisma/prisma.service";
import type { ManagementAccessService } from "../../rbac/management-access.service";
import type { SecretRefPort } from "../../secret-center/secret-ref";
import { ConfigurationService } from "../../configuration/configuration.service";
import { ITradePersonalPreferencesAccess } from "./personal-preferences-access.bridge";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { AdminRequest } from "../../auth/auth.types";
import { AuthService } from "../../auth/auth.service";
import { PermissionsService } from "../../rbac/permissions.service";
import { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";

test("B15 dedicated configuration key cannot use generic read/write even with a valid operator ID", () => {
  const owner = new ConfigurationService({} as PrismaService, {} as ManagementAccessService, {} as ConfigService, {} as SecretRefPort);
  assert.throws(() => owner.resolve("itrade.portal.settings"), ForbiddenException);
  assert.throws(() => owner.upsert("itrade.portal.settings", {} as never, "operator"), ForbiddenException);
});
function fixture({ denyAfter = false, changeProject = false, configFailure = false } = {}) {
  const state = { writes: [] as string[], commits: 0, rollbacks: 0 }, calls: string[] = [];
  let draft: string[], authChecks = 0, projectChecks = 0;
  const tx = { $queryRaw: async () => [{ id: "project-A" }] };
  const access = new ITradePersonalPreferencesAccess({ readiness: async () => ({ ready: true }),
    $transaction: async (operation: (tx: unknown) => Promise<unknown>) => {
      draft = [...state.writes]; try { const result = await operation(tx); state.writes = draft; state.commits++; return result; }
      catch (e) { state.rollbacks++; throw e; }
    } } as never,
  { assertSessionInTransaction: async (actual, claims) => { assert.equal(actual, tx); assert.equal(claims.sub, "member-A"); calls.push("auth"); if (++authChecks > 1 && denyAfter) throw new UnauthorizedException(); } },
  { projectId: async actual => { assert.equal(actual, tx); return ++projectChecks > 1 && changeProject ? "other-project" : "project-A"; },
    assertEnabledInTransaction: async (actual, project, plugin) => { assert.equal(actual, tx); assert.equal(project, "project-A"); assert.equal(plugin, "ai-itrade"); calls.push("plugin"); } },
  { readITradePortalSettingsInTransaction: async (actual, project) => { assert.equal(actual, tx); assert.equal(project, "project-A"); if (configFailure) throw new Error("config fault");
    return { settings: { projectDisplayName: "合成项目", defaultBusinessLanguage: "vi", hiddenClientModules: [] }, version: 0, source: "default" }; } });
  const request = { client: { id: "member-A", nickname: "Synthetic", email: null }, clientClaims: { sub: "member-A", sessionId: "real-session-port", tokenVersion: 3 }, correlationId: "synthetic-target" } as ClientRequest;
  return { state, calls, access, request, write: () => { draft.push("preference-and-original-audit"); } };
}
test("personal port uses one original transaction and caller-derived project/member with no Workspace grant", async () => {
  const f = fixture(); const result = await f.access.run(f.request, "save", async scope => {
    assert.equal(scope.projectId, "project-A"); assert.equal(scope.memberId, "member-A"); assert.equal(scope.defaultBusinessLanguage, "vi");
    assert.equal("workspaceId" in scope, false); f.write(); return "saved";
  });
  assert.equal(result, "saved"); assert.equal(f.state.commits, 1); assert.equal(f.state.writes.length, 1); assert.deepEqual(f.calls, ["plugin", "auth", "plugin", "auth"]);
});
test("post-operation session refusal rolls preference and audit back together", async () => {
  const f = fixture({ denyAfter: true }); await assert.rejects(f.access.run(f.request, "save", async () => { f.write(); return "not committed"; }), UnauthorizedException);
  assert.deepEqual(f.state.writes, []); assert.equal(f.state.rollbacks, 1); assert.equal(f.state.commits, 0);
});
test("changed project and broken project configuration never fall back to defaults or commit", async () => {
  for (const option of [{ changeProject: true }, { configFailure: true }]) {
    const f = fixture(option); await assert.rejects(f.access.run(f.request, "save", async () => { f.write(); return "no"; }));
    assert.equal(f.state.commits, 0); assert.deepEqual(f.state.writes, []);
  }
});
test("mismatched current request identity is rejected before a transaction", async () => {
  const f = fixture(); f.request.client = { id: "different", nickname: "Other", email: null };
  await assert.rejects(f.access.run(f.request, "read", async () => "no"), UnauthorizedException); assert.equal(f.state.commits + f.state.rollbacks, 0);
});
test("Admin session expiry during the final plugin await refuses the commit fence and rolls staged work back", async () => {
  let expired = false, pluginChecks = 0, committed = false, rolledBack = false;
  const calls: string[] = [], staged: string[] = [];
  const tx = { projectProfile: { findFirst: async () => ({ id: "project-A", organizationId: "org-A", environment: "test", status: "active", organization: { status: "active" } }) } };
  const originalAuth = { assertSessionInTransaction: async () => { calls.push(expired ? "auth-expired" : "auth-valid"); if (expired) throw new UnauthorizedException(); } };
  const modules = { get(token: unknown) {
    if (token === AuthService) return originalAuth;
    if (token === PermissionsService) return { authorizeInTransaction: async () => { calls.push("permission"); } };
    if (token === PluginRuntimeAccessService) return { projectId: async () => "project-A", assertEnabledInTransaction: async () => { calls.push("plugin"); if (++pluginChecks === 2) expired = true; } };
    throw new Error("Unexpected owner");
  } };
  const access = { write: async (_id: string, _permissions: string[], operation: (tx: unknown) => Promise<unknown>) => {
    try { const result = await operation(tx); committed = true; return result; }
    catch (e) { staged.length = 0; rolledBack = true; throw e; }
  } };
  const owner = new ConfigurationService({} as PrismaService, access as unknown as ManagementAccessService,
    { getOrThrow: (key: string) => key === "environment" ? "test" : "ai-itrade" } as ConfigService, {} as SecretRefPort, modules as never);
  const request = { user: { id: "admin-A" }, adminSession: { sub: "admin-A", sessionId: "original-session", tokenVersion: 1, transport: "bearer" } } as AdminRequest;
  // Exercise the original shared narrow transaction fence; this is a target double,
  // not evidence of PostgreSQL persistence (the real HTTP audit-fault test is separate).
  const boundary = owner as unknown as { portalAdmin<T>(r: AdminRequest, operation: () => Promise<T>): Promise<T> };
  await assert.rejects(boundary.portalAdmin(request, async () => { staged.push("config", "original-audit", "original-change"); return true; }), UnauthorizedException);
  assert.equal(calls.at(-1), "auth-expired"); assert.equal(committed, false); assert.equal(rolledBack, true); assert.deepEqual(staged, []);
});
test("unconfigured display fallback is explicit; corrupt or unaudited existing config is never treated as default", async () => {
  const owner = new ConfigurationService({} as PrismaService, {} as ManagementAccessService, {} as ConfigService, {} as SecretRefPort);
  const project = { projectId: "project-A", profile: { name: "x".repeat(80) } };
  let row: Record<string, unknown> | null = null;
  const tx = { scopedConfig: { findUnique: async () => row }, pluginInstallation: { findUnique: async () => ({ status: "enabled", version: "0.1.0", updatedAt: new Date() }) },
    configurationChange: { findUnique: async () => null } };
  const projection = owner as unknown as { portalSnapshot(tx: unknown, project: unknown): Promise<{ projectDisplayName: string; configValue: string | null }> };
  const result = await projection.portalSnapshot(tx, project); assert.equal(result.projectDisplayName, "AI-iTrade"); assert.equal(result.configValue, null); assert.equal(project.profile.name.length, 80);
  for (const fields of [{ status: "disabled" }, { deletedAt: new Date() }, {}]) {
    row = { id: "config-A", deletedAt: null, status: "active", valueType: "string", isPublic: false, sensitive: false, version: 1, configValue: "{}", updatedAt: new Date(), ...fields };
    await assert.rejects(projection.portalSnapshot(tx, project));
  }
});
