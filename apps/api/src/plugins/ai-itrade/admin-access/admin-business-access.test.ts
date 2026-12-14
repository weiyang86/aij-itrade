import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { AdminRequest, AdminSessionClaims } from "../../../auth/auth.types";
import { AdminWorkspaceAccessService } from "../../../client-workspaces/admin-workspace-access.service";
import { AuditProjectContext } from "../../../audit-log/audit-project-context";
import { ManagementAccessService } from "../../../rbac/management-access.service";
import { PermissionsService } from "../../../rbac/permissions.service";
import { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import { failureAudited } from "../entry-audit";
import { ITradeAdminBusinessAccess, ITRADE_ADMIN_PERMISSIONS } from "./index";

const MARKETING = ITRADE_ADMIN_PERMISSIONS.marketing, TRADE = ITRADE_ADMIN_PERMISSIONS.trade;

test("campaign and lead projections require their own original functional permission plus explicit enterprise grant", async () => {
  for (const code of [ITRADE_ADMIN_PERMISSIONS.campaign, ITRADE_ADMIN_PERMISSIONS.lead]) {
    const h = harness();
    await assert.rejects(h.list("A", code), status(403));
    h.state.permissions.add(code); h.state.activeCodes.push(code);
    assert.equal((await h.list("A", code)).enterpriseId, "A");
    const other = code === ITRADE_ADMIN_PERMISSIONS.campaign ? ITRADE_ADMIN_PERMISSIONS.lead : ITRADE_ADMIN_PERMISSIONS.campaign;
    await assert.rejects(h.list("A", other), status(403));
    h.state.grants.delete("ws-A");
    await assert.rejects(h.list("A", code), status(404));
  }
});
const READ = "admin.workspace.read", MANAGE = "admin.workspace.manage";
const status = (code: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === code;
type Grant = { workspaceId: string; mode: string; status: string; deletedAt: Date | null; namespace: string; projectId: string; sysUserId: string };
type Enterprise = { id: string; workspace_id: string; project_id: string; status: string; name: string; synthetic: boolean };
type RecordRow = { id: string; project_id: string; enterprise_id: string; kind: string; status: string; owner_member_id: string };
type Audit = Prisma.AuditLogCreateInput;

/** Offline ports only. Actual Foundation run/scope/assert, RBAC, project, lifecycle and iTrade
 * methods execute. Session/current-project and DB delegates are substitutes, not real PG/HTTP proof.
 */
function harness() {
  const config = new ConfigService({ namespace: "itrade:test", projectId: "itrade", environment: "test" });
  const request = { user: { id: "sys-admin", username: "admin", realName: "Admin", isSuperAdmin: false },
    adminSession: { sub: "sys-admin", sessionId: "session", tokenVersion: 4, transport: "cookie" }, correlationId: "cid" } as AdminRequest;
  const state = {
    session: true, account: true, project: true, enabled: true, superAdmin: false,
    expired: false, tokenVersion: 4, namespace: "itrade:test", sessionChecks: 0,
    permissions: new Set([READ, MARKETING, TRADE]), activeCodes: [READ, MANAGE, MARKETING, TRADE],
    grants: new Map<string, Grant>(), enterprises: new Map<string, Enterprise>(), records: new Map<string, RecordRow>(),
    workspaces: new Map<string, { kind: string; status: string; deletedAt: Date | null; personalOwnerMemberId: string | null }>(),
    queries: [] as { sql: string; values: unknown[] }[], trace: [] as string[], audits: [] as Audit[],
    committed: 0, rolledBack: 0, successAuditFails: false, failureAuditFails: false,
    afterAudit: undefined as (() => void) | undefined,
  };
  for (const id of ["A", "B"]) {
    state.grants.set("ws-" + id, { workspaceId: "ws-" + id, mode: "read", status: "active", deletedAt: null,
      namespace: "itrade:test", projectId: "project", sysUserId: "sys-admin" });
    state.enterprises.set(id, { id, workspace_id: "ws-" + id, project_id: "project", status: "active", name: "Enterprise " + id, synthetic: id === "B" });
    state.workspaces.set("ws-" + id, { kind: "organization", status: "active", deletedAt: null, personalOwnerMemberId: null });
  }
  state.records.set("record-A", { id: "record-A", project_id: "project", enterprise_id: "A", kind: "marketing-task", status: "active", owner_member_id: "client-member-other" });
  state.records.set("trade-A", { id: "trade-A", project_id: "project", enterprise_id: "A", kind: "trade-document", status: "active", owner_member_id: "client-member-other" });
  function allowed(grant: Grant) {
    const workspace = state.workspaces.get(grant.workspaceId);
    return grant.sysUserId === "sys-admin" && grant.namespace === config.getOrThrow("namespace") && grant.projectId === "project"
      && grant.status === "active" && grant.deletedAt === null && ["read", "manage"].includes(grant.mode)
      && workspace?.kind === "organization" && workspace.status === "active" && workspace.deletedAt === null && workspace.personalOwnerMemberId === null;
  }
  function scopeQuery(query: { where: unknown }) {
    const where = query.where as { workspaceId?: string };
    const scope = Object.fromEntries(Object.entries(where).filter(([key]) => key !== "workspaceId"));
    assert.deepEqual(scope, owner.scope("sys-admin", "project"));
    return [...state.grants.values()].filter(grant => allowed(grant) && (where.workspaceId === undefined || where.workspaceId === grant.workspaceId));
  }
  const raw = async (strings: TemplateStringsArray | Prisma.Sql, ...params: unknown[]) => {
    const sql = (Array.isArray(strings) ? strings.join("?") : (strings as Prisma.Sql).sql).replace(/\s+/g, " ");
    const values = Array.isArray(strings) ? params : (strings as Prisma.Sql).values;
    state.queries.push({ sql, values });
    if (sql.includes("public.admin_workspace_grant")) { state.trace.push("grant-row-lock"); return []; }
    if (sql.includes("FROM public.client_workspace w") && !sql.includes("ai_itrade_enterprise")) {
      state.trace.push(sql.includes(" IN ") ? "workspace-bulk-lock" : "workspace-row-lock");
      const ids = sql.includes(" IN ") ? values.map(String) : [String(values[0])];
      return ids.filter(id => {
        const workspace = state.workspaces.get(id);
        return !!workspace && workspace.kind === "organization" && workspace.status === "active"
          && workspace.deletedAt === null && workspace.personalOwnerMemberId === null;
      }).sort().map(id => ({ id }));
    }
    if (sql.includes("public.ai_itrade_enterprise")) {
      assert.match(sql, /FOR SHARE/);
      const directoryGranted = sql.includes("workspace_id IN") && !sql.includes("JOIN public.client_workspace");
      const directoryRecheck = sql.includes("JOIN public.client_workspace") && sql.includes(".id IN");
      const directoryAll = sql.includes("JOIN public.client_workspace") && !sql.includes(".id IN");
      return [...state.enterprises.values()].filter(row => {
        if (row.project_id !== values[0] || row.status !== "active") return false;
        if (directoryGranted) return values.slice(1).includes(row.workspace_id);
        const workspace = state.workspaces.get(row.workspace_id);
        const organization = !!workspace && workspace.kind === "organization" && workspace.status === "active"
          && workspace.deletedAt === null && workspace.personalOwnerMemberId === null;
        if (directoryRecheck) return organization && values.slice(1).includes(row.id);
        if (directoryAll) return organization;
        return row.id === values[1];
      });
    }
    if (sql.includes("public.ai_itrade_scoped_record")) {
      assert.match(sql, /FOR SHARE/);
      const row = state.records.get(String(values[0]));
      return row && row.project_id === values[1] && row.enterprise_id === values[2] && row.kind === values[3] && row.status === "active" ? [row] : [];
    }
    throw new Error("Unexpected SQL");
  };
  const tx = {
    $queryRaw: raw,
    $executeRaw: async (strings: TemplateStringsArray, ...params: unknown[]) => {
      const sql = strings.join("?");
      if (sql.includes("aij-admin-users-write")) state.trace.push("admin-advisory");
      else if (params[0] === "plugin-lifecycle:project:ai-itrade") state.trace.push("plugin-advisory");
      else if (String(params[0]).startsWith("aij-client-workspace-membership:")) state.trace.push("workspace-advisory");
      else throw new Error("Unexpected lock");
      return 1;
    },
    projectProfile: { findFirst: async (query: unknown) => {
      assert.deepEqual(query, { where: { code: "itrade-test", status: "active", deletedAt: null, organization: { status: "active", deletedAt: null } }, select: { id: true } });
      return state.project ? { id: "project" } : null;
    } },
    pluginInstallation: { findUnique: async (query: unknown) => {
      assert.deepEqual(query, { where: { projectId_pluginCode: { projectId: "project", pluginCode: "ai-itrade" } }, select: { status: true } });
      return { status: state.enabled ? "enabled" : "disabled" };
    } },
    sysUser: { findFirst: async () => state.account ? { id: "sys-admin", isSuperAdmin: state.superAdmin,
      userRoles: [{ role: { roleCode: "admin", permissions: [...state.permissions].map(permissionCode => ({ permission: { permissionCode } })) } }] } : null },
    sysPermission: { findMany: async () => state.activeCodes.map(permissionCode => ({ permissionCode })) },
    adminWorkspaceGrant: {
      findFirst: async (query: { where: unknown }) => scopeQuery(query)[0] ?? null,
      findMany: async (query: { where: unknown }) => scopeQuery(query).map(grant => ({ workspaceId: grant.workspaceId })),
    },
    auditLog: { create: async ({ data }: { data: Audit }) => {
      state.trace.push("success-audit");
      if (state.successAuditFails) throw new Error("SECRET audit SQL text");
      state.audits.push(data); state.afterAudit?.(); return data;
    } },
  };
  const prisma = {
    readiness: async () => ({ ready: true }),
    $transaction: async <T>(execute: (client: typeof tx) => Promise<T>, options: unknown): Promise<T> => {
      assert.deepEqual(options, { maxWait: 3000, timeout: 5000 });
      const before = [...state.audits];
      try { const result = await execute(tx); state.committed++; state.trace.push("commit"); return result; }
      catch (error) { state.audits = before; state.rolledBack++; state.trace.push("rollback"); throw error; }
    },
    auditLog: { create: async ({ data }: { data: Audit }) => {
      if (state.failureAuditFails) throw new Error("SECRET failure audit");
      state.trace.push("failure-audit"); state.audits.push(data); return data;
    } },
  };
  const db = prisma as unknown as ConstructorParameters<typeof PermissionsService>[0];
  const permissions = new PermissionsService(db), management = new ManagementAccessService(db, permissions);
  const auth = { assertSessionInTransaction: async (client: unknown, claims: AdminSessionClaims) => {
    assert.equal(client, tx); state.sessionChecks++; state.trace.push("session");
    if (!state.session || !state.account || state.expired || claims.tokenVersion !== state.tokenVersion || state.namespace !== config.getOrThrow("namespace")) {
      throw new UnauthorizedException("SECRET invalid session");
    }
  } };
  const contexts = { assertCurrentProjectInTransaction: async (client: unknown) => {
    assert.equal(client, tx); if (!state.project) throw new ServiceUnavailableException("SECRET project");
  } };
  const owner = new AdminWorkspaceAccessService(db, management, permissions,
    auth as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[3], config,
    contexts as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[5], new AuditProjectContext(config));
  const plugins = new PluginRuntimeAccessService(db, config);
  const service = new ITradeAdminBusinessAccess(db, owner, plugins, permissions);
  const list = (enterpriseId = "A", permission: string = MARKETING) => service.run(request, { enterpriseId, permission, action: "list" }, async scope => {
    assert.equal(scope.tx, tx); return { enterpriseId: scope.enterpriseId, actor: scope.actorSysUserId };
  });
  return { state, request, owner, service, tx, list, config };
}

const AUDIT_CODES = ["admin.log.read", "plugin.ai-itrade.business-audit.view"];
function enableAudit(h: ReturnType<typeof harness>) {
  AUDIT_CODES.forEach(code => { h.state.permissions.add(code); h.state.activeCodes.push(code); });
}
test("export has a fixed extra permission, cannot enter through ordinary read, and rechecks after audit", async () => {
  const code = "plugin.ai-itrade.business-audit.export";
  const selection = { enterpriseId: "A", permission: MARKETING, action: "audit-export" };
  const h = harness(); enableAudit(h);
  await assert.rejects(h.service.runBusinessAuditExport(h.request, selection, async () => "csv"), status(403));
  await assert.rejects(h.service.directoryBusinessAuditExport(h.request, MARKETING), status(403));
  h.state.permissions.add(code); h.state.activeCodes.push(code);
  await assert.rejects(h.service.run(h.request, selection, async () => assert.fail("No read bypass")), status(400));
  await assert.rejects(h.service.runBusinessAudit(h.request, selection, async () => assert.fail("No audit-read bypass")), status(400));
  assert.equal(await h.service.runBusinessAuditExport(h.request, selection, async () => "csv"), "csv");
  h.state.afterAudit = () => { h.state.permissions.delete(code); };
  const committed = h.state.committed;
  await assert.rejects(h.service.runBusinessAuditExport(h.request, selection, async () => "csv"), status(403));
  assert.equal(h.state.committed, committed);
  h.state.grants.clear();
  await assert.rejects(h.service.directoryBusinessAuditExport(h.request, MARKETING), status(403));
});
test("export overflow remains an explicit safe conflict and returns no value", async () => {
  const h = harness(); enableAudit(h);
  h.state.permissions.add("plugin.ai-itrade.business-audit.export"); h.state.activeCodes.push("plugin.ai-itrade.business-audit.export");
  await assert.rejects(h.service.runBusinessAuditExport(h.request, { enterpriseId: "A", permission: MARKETING, action: "audit-export" },
    async () => { throw new HttpException("SECRET raw projection", 409); }), e => status(409)(e) && !String(e).includes("SECRET"));
  assert.equal(h.state.committed, 0);
});
test("business audit requires both original audit permissions as well as domain and explicit grant", async () => {
  for (const missing of [...AUDIT_CODES, MARKETING]) {
    const h = harness(); enableAudit(h); h.state.permissions.delete(missing);
    await assert.rejects(h.service.runBusinessAudit(h.request, { enterpriseId: "A", permission: MARKETING, action: "list" },
      async () => assert.fail("Denied audit must not enter query")), status(403));
    assert.equal(h.state.committed, 0);
  }
  const h = harness(); enableAudit(h); h.state.grants.clear();
  await assert.rejects(h.service.runBusinessAudit(h.request, { enterpriseId: "A", permission: MARKETING, action: "list" },
    async () => assert.fail("Audit permissions cannot replace grant")), status(404));
});
test("business audit checks permissions after query and after success audit before committing", async () => {
  for (const phase of ["query", "audit"] as const) for (const code of AUDIT_CODES) {
    const h = harness(); enableAudit(h);
    if (phase === "audit") h.state.afterAudit = () => { h.state.permissions.delete(code); };
    await assert.rejects(h.service.runBusinessAudit(h.request, { enterpriseId: "A", permission: MARKETING, action: "list" }, async scope => {
      assert.equal(scope.tx, h.tx); if (phase === "query") h.state.permissions.delete(code); return { private: true };
    }), status(403));
    assert.equal(h.state.committed, 0); assert.equal(h.state.audits.filter(row => row.status === "success").length, 0);
  }
});
test("empty enterprise audit directory still checks both permissions before and after audit", async () => {
  const good = harness(); enableAudit(good); good.state.grants.clear();
  assert.deepEqual((await good.service.directoryBusinessAudit(good.request, MARKETING)).enterprises, []);
  assert.equal(good.state.committed, 1);
  for (const phase of ["entry", "audit"] as const) for (const code of AUDIT_CODES) {
    const h = harness(); enableAudit(h); h.state.grants.clear();
    if (phase === "entry") h.state.permissions.delete(code);
    else h.state.afterAudit = () => { h.state.permissions.delete(code); };
    await assert.rejects(h.service.directoryBusinessAudit(h.request, MARKETING), status(403));
    assert.equal(h.state.committed, 0); assert.equal(h.state.audits.filter(row => row.status === "success").length, 0);
  }
});

test("directory and list share exact active enterprise mapping; read grants admit no manage capability", async () => {
  const h = harness();
  assert.deepEqual(await h.service.directory(h.request, MARKETING), { projectId: "project", enterprises: [
    { id: "A", name: "Enterprise A", synthetic: false }, { id: "B", name: "Enterprise B", synthetic: true }] });
  for (const id of ["A", "B"]) assert.deepEqual(await h.list(id), { enterpriseId: id, actor: "sys-admin" });
  const audit = h.state.audits.at(-1)!;
  assert.equal(audit.userId, "sys-admin"); assert.equal(audit.method, "GET"); assert.equal(audit.workspaceId, "ws-B");
  assert.deepEqual(audit.requestSummary, { correlationId: "cid", permission: MARKETING, enterpriseId: "B", projectId: "project" });
  assert.ok(h.state.trace.includes("admin-advisory")); assert.ok(h.state.trace.includes("workspace-advisory"));
  assert.ok(h.state.trace.includes("grant-row-lock")); assert.equal(h.state.trace.at(-1), "commit");
  const lastAudit = h.state.trace.lastIndexOf("success-audit");
  assert.ok(h.state.trace.lastIndexOf("session") > lastAudit);
});

test("SuperAdmin lists and selects all active enterprises without explicit grants", async () => {
  const h = harness(); h.state.superAdmin = true; h.request.user = { ...h.request.user!, isSuperAdmin: true }; h.state.grants.clear();
  assert.deepEqual(await h.service.directory(h.request, MARKETING), { projectId: "project", enterprises: [
    { id: "A", name: "Enterprise A", synthetic: false }, { id: "B", name: "Enterprise B", synthetic: true }] });
  for (const id of ["A", "B"]) assert.deepEqual(await h.list(id), { enterpriseId: id, actor: "sys-admin" });
  assert.equal(h.state.queries.some(query => query.sql.includes("admin_workspace_grant") && query.sql.includes("FOR SHARE OF")), false);
});

test("SuperAdmin directory bulk-locks workspaces instead of per-enterprise assertScope loops", async () => {
  const h = harness(); h.state.superAdmin = true; h.request.user = { ...h.request.user!, isSuperAdmin: true }; h.state.grants.clear();
  for (let i = 0; i < 20; i++) {
    const id = "E" + i, workspaceId = "ws-E" + i;
    h.state.workspaces.set(workspaceId, { kind: "organization", status: "active", deletedAt: null, personalOwnerMemberId: null });
    h.state.enterprises.set(id, { id, workspace_id: workspaceId, project_id: "project", status: "active",
      name: "Enterprise " + id, synthetic: false });
  }
  assert.equal((await h.service.directory(h.request, MARKETING)).enterprises.length, 22);
  assert.ok(h.state.trace.filter(step => step === "workspace-bulk-lock").length >= 2);
  assert.equal(h.state.trace.filter(step => step === "workspace-row-lock").length, 0);
  assert.equal(h.state.queries.some(query => /\bDISTINCT\b/i.test(query.sql) && /FOR SHARE/i.test(query.sql)), false);
});

test("SuperAdmin still reads enterprises when foundation workspace codes are absent from the dictionary", async () => {
  const h = harness(); h.state.superAdmin = true; h.request.user = { ...h.request.user!, isSuperAdmin: true }; h.state.grants.clear();
  h.state.activeCodes = h.state.activeCodes.filter(code => code !== READ && code !== MANAGE);
  h.state.permissions.delete(READ); h.state.permissions.delete(MANAGE);
  assert.deepEqual((await h.service.directory(h.request, MARKETING)).enterprises.map(row => row.id), ["A", "B"]);
  assert.deepEqual(await h.list("A"), { enterpriseId: "A", actor: "sys-admin" });
  h.state.activeCodes = h.state.activeCodes.filter(code => code !== MARKETING);
  await assert.rejects(h.service.directory(h.request, MARKETING), status(403));
});

test("non-super administrator without grants still sees an empty directory", async () => {
  const h = harness(); h.state.grants.clear();
  assert.deepEqual(await h.service.directory(h.request, MARKETING), { projectId: "project", enterprises: [] });
  await assert.rejects(h.list(), status(404));
});

test("SuperAdmin directory still excludes disabled or personal organization workspaces", async () => {
  const h = harness(); h.state.superAdmin = true; h.request.user = { ...h.request.user!, isSuperAdmin: true }; h.state.grants.clear();
  h.state.workspaces.get("ws-A")!.status = "disabled";
  assert.deepEqual((await h.service.directory(h.request, MARKETING)).enterprises.map(row => row.id), ["B"]);
  await assert.rejects(h.list("A"), status(404));
  h.state.workspaces.get("ws-A")!.status = "active";
  h.state.workspaces.get("ws-A")!.personalOwnerMemberId = "member";
  assert.deepEqual((await h.service.directory(h.request, MARKETING)).enterprises.map(row => row.id), ["B"]);
  await assert.rejects(h.list("A"), status(404));
});

test("the reused original owner keeps read/manage distinct and checks session after callback", async () => {
  const h = harness(); const claims = h.request.adminSession!;
  const read = await h.owner.run(claims, "ws-A", false, async (_tx, context) => context.canManage);
  assert.equal(read, false);
  await assert.rejects(h.owner.run(claims, "ws-A", true, async () => "must not write"), status(403));
  h.state.grants.get("ws-A")!.mode = "manage";
  h.state.permissions.add(MANAGE);
  assert.equal(await h.owner.run(claims, "ws-A", false, async (_tx, context) => context.canManage), true);
  const committed = h.state.committed;
  await assert.rejects(h.owner.run(claims, "ws-A", false, async () => { h.state.expired = true; return "must not escape"; }), status(401));
  assert.equal(h.state.committed, committed);
});

for (const [name, mutate] of [
  ["revoked", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.status = "suspended"; }],
  ["deleted", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.deletedAt = new Date(); }],
  ["wrong mode", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.mode = "invalid"; }],
  ["foreign project grant", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.projectId = "other"; }],
  ["foreign namespace grant", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.namespace = "other"; }],
  ["another SysUser grant", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.sysUserId = "other"; }],
  ["disabled workspace", (h: ReturnType<typeof harness>) => { h.state.workspaces.get("ws-A")!.status = "disabled"; }],
  ["deleted workspace", (h: ReturnType<typeof harness>) => { h.state.workspaces.get("ws-A")!.deletedAt = new Date(); }],
  ["personal workspace", (h: ReturnType<typeof harness>) => { h.state.workspaces.get("ws-A")!.kind = "personal"; }],
  ["personal owner", (h: ReturnType<typeof harness>) => { h.state.workspaces.get("ws-A")!.personalOwnerMemberId = "member"; }],
] as const) {
  test(name + " is absent from directory and cannot be selected", async () => {
    const h = harness(); mutate(h);
    assert.deepEqual((await h.service.directory(h.request, MARKETING)).enterprises.map(row => row.id), ["B"]);
    await assert.rejects(h.list(), status(404));
  });
}

test("manage grant does not create functional RBAC", async () => {
  const h = harness(); h.state.grants.get("ws-A")!.mode = "manage"; h.state.permissions.delete(MARKETING);
  await assert.rejects(h.service.directory(h.request, MARKETING), status(403));
  await assert.rejects(h.list(), status(403));
  assert.deepEqual(await h.list("A", TRADE), { enterpriseId: "A", actor: "sys-admin" });
});

test("both workspace read and matching ledger permission are required, live on each request", async () => {
  const h = harness(); await h.list(); h.state.permissions.delete(READ);
  await assert.rejects(h.list(), status(403)); await assert.rejects(h.service.directory(h.request, MARKETING), status(403));
});

for (const enterpriseId of ["forged", "B"]) test("forged/cross-project selection rejected: " + enterpriseId, async () => {
  const h = harness(); h.state.enterprises.get("B")!.project_id = "foreign";
  await assert.rejects(h.list(enterpriseId), status(404));
  assert.deepEqual((await h.service.directory(h.request, MARKETING)).enterprises.map(row => row.id), ["A"]);
});

test("inactive enterprise cannot be read or enumerated", async () => {
  const h = harness(); h.state.enterprises.get("A")!.status = "disabled";
  await assert.rejects(h.list(), status(404));
  assert.deepEqual((await h.service.directory(h.request, MARKETING)).enterprises.map(row => row.id), ["B"]);
});

for (const [name, mutate] of [
  ["old session", (h: ReturnType<typeof harness>) => { h.state.session = false; }],
  ["disabled account", (h: ReturnType<typeof harness>) => { h.state.account = false; }],
  ["clock expiry", (h: ReturnType<typeof harness>) => { h.state.expired = true; }],
  ["token version", (h: ReturnType<typeof harness>) => { h.state.tokenVersion++; }],
  ["session namespace", (h: ReturnType<typeof harness>) => { h.state.namespace = "other"; }],
] as const) test(name + " is rejected by original owner's session port", async () => {
  const h = harness(); await h.list(); mutate(h);
  await assert.rejects(h.list(), status(401)); await assert.rejects(h.service.directory(h.request, MARKETING), status(401));
  assert.equal(h.state.audits.at(-1)?.status, "failed");
});

test("anonymous and inconsistent AdminRequest are 401; no client identity substitution", async () => {
  const h = harness(); delete h.request.adminSession;
  await assert.rejects(h.list(), status(401)); assert.equal(h.state.audits.at(-1)?.userId, undefined);
  h.request.adminSession = { sub: "client-member-other", sessionId: "session", tokenVersion: 4, transport: "cookie" };
  await assert.rejects(h.list(), status(401)); assert.equal(h.state.audits.at(-1)?.userId, undefined);
});

test("enterprise read includes another member's record without assigning SysUser a membership", async () => {
  const h = harness();
  for (const action of ["detail", "version", "audit-read"]) {
    const result = await h.service.run(h.request, { enterpriseId: "A", permission: MARKETING, action, recordId: "record-A" }, async scope => {
      assert.equal(scope.actorSysUserId, "sys-admin"); assert.notEqual(scope.actorSysUserId, "client-member-other"); return "safe read DTO";
    });
    assert.equal(result, "safe read DTO");
  }
  await assert.rejects(h.service.run(h.request, { enterpriseId: "B", permission: MARKETING, action: "detail", recordId: "record-A" }, async () => "secret"), status(404));
  await assert.rejects(h.service.run(h.request, { enterpriseId: "A", permission: TRADE, action: "detail", recordId: "record-A" }, async () => "secret"), status(404));
});

test("selection rejects write/export, arbitrary permissions and client workspace/owner", async () => {
  const h = harness(); let called = 0;
  for (const input of [
    { action: "export" }, { action: "write" }, { action: "directory" }, { action: "__proto__" },
    { permission: "plugin.ai-itrade.project.view" }, { permission: MANAGE },
    { workspaceId: "ws-B" }, { owner: "sys-admin" }, { role: "superadmin" }, { recordId: "record-A" },
    { action: "detail" }, { enterpriseId: "invalid value" },
  ]) {
    await assert.rejects(h.service.run(h.request, { enterpriseId: "A", permission: MARKETING, action: "list", ...input }, async () => ++called), status(400));
  }
  assert.equal(called, 0); assert.equal(h.state.committed, 0);
});

test("plugin and project gate are required even for empty directories", async () => {
  const h = harness(); h.state.grants.clear(); h.state.enabled = false;
  await assert.rejects(h.service.directory(h.request, MARKETING), status(404)); await assert.rejects(h.list(), status(404));
  h.state.enabled = true; h.state.project = false;
  await assert.rejects(h.service.directory(h.request, MARKETING), status(503));
});

for (const [name, mutate, expected] of [
  ["grant", (h: ReturnType<typeof harness>) => { h.state.grants.get("ws-A")!.status = "suspended"; }, 404],
  ["RBAC", (h: ReturnType<typeof harness>) => { h.state.permissions.delete(MARKETING); }, 403],
  ["session", (h: ReturnType<typeof harness>) => { h.state.session = false; }, 401],
  ["enterprise", (h: ReturnType<typeof harness>) => { h.state.enterprises.get("A")!.status = "disabled"; }, 404],
  ["workspace mapping", (h: ReturnType<typeof harness>) => { h.state.enterprises.get("A")!.workspace_id = "ws-B"; }, 403],
  ["plugin", (h: ReturnType<typeof harness>) => { h.state.enabled = false; }, 404],
] as const) test("post-callback " + name + " change prevents delivery and rolls back", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, { enterpriseId: "A", permission: MARKETING, action: "list" }, async () => {
    mutate(h); return "must not escape";
  }), status(expected));
  assert.equal(h.state.committed, 0); assert.equal(h.state.rolledBack, 1);
  assert.equal(h.state.audits.filter(audit => audit.status === "success").length, 0);
  assert.ok(h.state.trace.indexOf("rollback") < h.state.trace.indexOf("failure-audit"));
});

test("success audit failure rejects result, rolls transaction back and emits safe failure audit", async () => {
  const h = harness(); h.state.successAuditFails = true;
  await assert.rejects(h.list(), status(503)); assert.equal(h.state.committed, 0); assert.equal(h.state.rolledBack, 1);
  assert.equal(h.state.audits.length, 1); assert.equal(h.state.audits[0].status, "failed"); assert.ok(failureAudited(h.request));
  assert.equal(JSON.stringify(h.state.audits).includes("SECRET"), false);
  assert.equal(h.state.audits[0].userId, "sys-admin");
});

test("directory success audit failure also rejects all names", async () => {
  const h = harness(); h.state.successAuditFails = true;
  await assert.rejects(h.service.directory(h.request, MARKETING), status(503)); assert.equal(h.state.committed, 0);
});

test("directory post-audit grant change discards names and its success audit", async () => {
  const h = harness(); h.state.afterAudit = () => { h.state.grants.get("ws-A")!.status = "suspended"; };
  await assert.rejects(h.service.directory(h.request, MARKETING), status(404));
  assert.equal(h.state.committed, 0); assert.equal(h.state.rolledBack, 1);
  assert.equal(h.state.audits.filter(audit => audit.status === "success").length, 0);
});

test("clock expiry after audit discards success row and response under original run", async () => {
  const h = harness(); h.state.afterAudit = () => { h.state.expired = true; };
  await assert.rejects(h.list(), status(401)); assert.equal(h.state.audits.filter(audit => audit.status === "success").length, 0);
  assert.equal(h.state.committed, 0);
});

test("failure audit outage yields sanitized 503, never a successful projection", async () => {
  const h = harness(); h.state.failureAuditFails = true; h.state.grants.clear();
  await assert.rejects(h.list(), status(503)); assert.equal(h.state.committed, 0); assert.equal(failureAudited(h.request), false);
});

test("invalid CID/body/token never enter audit; valid actor is original SysUser", async () => {
  const h = harness(); h.request.correlationId = "secret token with spaces";
  Object.assign(h.request, { body: { token: "SECRET BODY" }, url: "/?token=SECRET", headers: { authorization: "SECRET" } });
  await h.list(); const audit = h.state.audits[0];
  assert.equal(JSON.stringify(audit).includes("SECRET"), false); assert.equal(JSON.stringify(audit).includes("secret token"), false);
  assert.equal(audit.userId, "sys-admin"); assert.match(String((audit.requestSummary as { correlationId: string }).correlationId), /^[a-f0-9-]{36}$/);
});
