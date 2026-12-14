import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException, UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import { AdminWorkspaceAccessService } from "../../../client-workspaces/admin-workspace-access.service";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { ENTERPRISE_LEDGER_PERMISSION } from "./access.port";
import { pageQuery } from "./dto";
import { EnterpriseLedgerController, EnterpriseLedgerEntryGuard, EnterpriseLedgerExceptionFilter } from "./enterprise-ledger.controller";
import { EnterpriseLedgerService } from "./enterprise-ledger.service";
import { FoundationEnterpriseLedgerAccess } from "./foundation-access.adapter";
import { EnterpriseLedgerRepository } from "./repository";

const claims = { sub: "sys-admin", sessionId: "session-A", tokenVersion: 1, transport: "cookie" as const };
const request = () => ({ user: { id: claims.sub }, adminSession: claims, correlationId: "cid-A" }) as AdminRequest;
const time = new Date("2026-11-30T00:00:00Z");
export const enterpriseRow = (id = "enterprise-A", workspaceId = "workspace-A") => ({ id, workspaceId, projectId: "project-A", code: id,
  name: "企业" + id, workspaceName: "原组织", synthetic: true, currentMemberCount: 2, createdAt: time, updatedAt: time });
export const memberRow = (memberId = "member-A", accountStatus = "active") => ({ memberId, displayName: "成员", accountStatus,
  joinedAt: time, accountCreatedAt: time, lastLoginAt: null });
type FixtureOptions = { grants?: string[]; permission?: boolean; sessionValid?: boolean; plugin?: boolean; auditFail?: boolean; failureAuditFail?: boolean; superAdmin?: boolean };
function fixture(options: FixtureOptions = {}) {
  let grants = options.grants ?? ["workspace-A", "workspace-B"], permission = options.permission ?? true;
  let sessionValid = options.sessionValid ?? true, plugin = options.plugin ?? true, mapping = true;
  const superAdmin = options.superAdmin ?? false;
  const queries: { sql: string; values: unknown[] }[] = [], txAudits: unknown[] = [], failures: unknown[] = [];
  let replies: unknown[] = [], committed = false, rolledBack = false, sessionChecks = 0;
  const actorPermissions = () => permission
    ? (superAdmin ? [ENTERPRISE_LEDGER_PERMISSION] : ["admin.workspace.read", ENTERPRISE_LEDGER_PERMISSION])
    : [];
  const tx = {
    $executeRaw: async () => 1,
    $queryRaw: async (query: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const sql = "sql" in query && typeof (query as Prisma.Sql).sql === "string" ? (query as Prisma.Sql).sql
        : "text" in query ? (query as Prisma.Sql).text : (query as TemplateStringsArray).join("?");
      const params = "values" in query && !Array.isArray(query) ? (query as Prisma.Sql).values as unknown[] : values;
      queries.push({ sql, values: params });
      if (sql.includes("SELECT g.id")) return [];
      if (sql.includes("FROM public.client_workspace w") && sql.includes("EXISTS") && sql.includes("ai_itrade_enterprise")) {
        return mapping ? [{ workspace_id: "workspace-A" }, { workspace_id: "workspace-B" }] : [];
      }
      if (sql.includes("FROM public.client_workspace w") && /\bIN\s*\(/i.test(sql) && !sql.includes("ai_itrade_enterprise")) {
        return params.map(id => ({ id: String(id) }));
      }
      if (sql.includes("FROM public.client_workspace w") && /w\.id\s*=/.test(sql) && !sql.includes("ai_itrade_enterprise")) {
        const id = String(params[0]);
        return id === "workspace-A" || id === "workspace-B" ? [{ id }] : [];
      }
      if (sql.includes("SELECT e.id,e.workspace_id")) {
        const id = params[1];
        return mapping && (id === "enterprise-A" || id === "enterprise-B") ? [{ id, workspace_id: id === "enterprise-A" ? "workspace-A" : "workspace-B" }] : [];
      }
      const result = replies.shift(); if (result instanceof Error) throw result; return result;
    },
    adminWorkspaceGrant: {
      findMany: async ({ where }: { where: Prisma.AdminWorkspaceGrantWhereInput }) => {
        assert.equal(where.sysUserId, "sys-admin"); assert.equal(where.projectId, "project-A"); assert.equal(where.namespace, "itrade-test");
        assert.equal(where.status, "active"); assert.deepEqual(where.mode, { in: ["read", "manage"] });
        return grants.map(workspaceId => ({ workspaceId }));
      },
      findFirst: async ({ where }: { where: { workspaceId: string } }) => grants.includes(where.workspaceId) ? { mode: "read" } : null,
    },
    auditLog: { create: async (data: unknown) => { if (options.auditFail) throw new Error("SECRET_DB"); txAudits.push(data); } },
  };
  const prisma = { $transaction: async (operation: (tx: unknown) => Promise<unknown>) => {
    committed = false; rolledBack = false;
    try { const result = await operation(tx); committed = true; return result; } catch (error) { rolledBack = true; txAudits.length = 0; throw error; }
  }, auditLog: { create: async (data: unknown) => { if (options.failureAuditFail) throw new Error("SECRET_AUDIT"); failures.push(data); } } };
  // Exercise the ACTUAL Foundation scope/run/assert owner. Only the DB and external owner dependencies
  // are test doubles; this is not real HTTP/SQL acceptance, which remains the root's responsibility.
  const access = new AdminWorkspaceAccessService(
    prisma as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[0],
    { database: (operation: () => unknown) => operation() } as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[1],
    {
      resolveInTransaction: async (_tx: unknown, actor: string) => {
        assert.equal(actor, "sys-admin");
        return { id: actor, isSuperAdmin: superAdmin, roles: [], permissions: [], effectivePermissions: actorPermissions() };
      },
      authorizeInTransaction: async (_tx: unknown, actor: string, required: string[]) => {
        assert.equal(actor, "sys-admin"); assert.ok(required.includes(ENTERPRISE_LEDGER_PERMISSION));
        if (!permission || !required.every(code => actorPermissions().includes(code))) throw new ForbiddenException();
        return { id: actor, isSuperAdmin: false, roles: [], permissions: [], effectivePermissions: actorPermissions() };
      },
    } as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[2],
    { assertSessionInTransaction: async (_tx: unknown, actor: unknown) => { sessionChecks++; assert.deepEqual(actor, claims); if (!sessionValid) throw new UnauthorizedException(); } } as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[3],
    new ConfigService({ namespace: "itrade-test" }),
    { assertCurrentProjectInTransaction: async () => {} } as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[5],
    { projectId: async () => "project-A" } as unknown as ConstructorParameters<typeof AdminWorkspaceAccessService>[6],
  );
  const adapter = new FoundationEnterpriseLedgerAccess(prisma as unknown as ConstructorParameters<typeof FoundationEnterpriseLedgerAccess>[0], access,
    { assertEnabledInTransaction: async () => { if (!plugin) throw new NotFoundException(); } });
  const service = new EnterpriseLedgerService(adapter);
  return { service, adapter, queries, txAudits, failures, tx, setReplies: (...rows: unknown[]) => { replies = rows; },
    revoke: () => { grants = []; }, deny: () => { permission = false; }, expire: () => { sessionValid = false; }, disable: () => { plugin = false; },
    unmap: () => { mapping = false; }, get committed() { return committed; }, get rolledBack() { return rolledBack; }, get sessionChecks() { return sessionChecks; } };
}

test("page and ID DTOs reject foreign selectors, alternate sizes and malformed values before SQL", async () => {
  assert.deepEqual(pageQuery({}), { page: 1, pageSize: 20 });
  assert.deepEqual(pageQuery({ page: "2", pageSize: "20" }), { page: 2, pageSize: 20 });
  for (const q of [null, [], { workspaceId: "B" }, { page: "01" }, { page: 0 }, { page: 1.2 }, { page: "1e2" }, { page: [] }, { pageSize: 100 }, { pageSize: "020" }]) {
    assert.throws(() => pageQuery(q), BadRequestException);
  }
  const f = fixture();
  await assert.rejects(async () => f.service.enterprise(request(), "../B", {}), BadRequestException);
  await assert.rejects(async () => f.service.enterprise(request(), "enterprise-A", { memberId: "x" }), BadRequestException);
  assert.equal(f.queries.length, 0);
});
test("two explicitly granted enterprises use actual Foundation scope; selected mappings never use SysUser as Member", async () => {
  const f = fixture(); f.setReplies([{ total: 2, items: [enterpriseRow(), enterpriseRow("enterprise-B", "workspace-B")] }]);
  const directory = await f.service.directory(request(), {});
  assert.equal(directory.total, 2); assert.equal(f.committed, true); assert.ok(f.sessionChecks >= 3);
  const directorySql = f.queries.find(query => query.sql.includes("WITH scoped"))!;
  assert.ok(directorySql.values.includes("workspace-A") && directorySql.values.includes("workspace-B"));
  assert.equal(directorySql.values.includes("sys-admin"), false);
  f.setReplies([enterpriseRow("enterprise-B", "workspace-B")]);
  assert.equal((await f.service.enterprise(request(), "enterprise-B", {})).workspaceId, "workspace-B");
  assert.ok(f.txAudits.length >= 2);
});
test("non-super administrator still requires explicit grants; marketing/trade permission never substitutes", async () => {
  const noGrant = fixture({ grants: [] }); noGrant.setReplies([{ total: 0, items: [] }]);
  assert.equal((await noGrant.service.directory(request(), {})).total, 0);
  await assert.rejects(noGrant.service.members(request(), "enterprise-A", {}), NotFoundException);
  const noPermission = fixture({ permission: false });
  await assert.rejects(noPermission.service.members(request(), "enterprise-A", {}), ForbiddenException);
  assert.equal(noPermission.queries.some(query => query.sql.includes("WITH scoped")), false);
});

test("SuperAdmin directory and members work without grants and without admin.workspace.read in the dictionary", async () => {
  const f = fixture({ grants: [], superAdmin: true });
  f.setReplies([{ total: 2, items: [enterpriseRow(), enterpriseRow("enterprise-B", "workspace-B")] }]);
  const directory = await f.service.directory(request(), {});
  assert.equal(directory.total, 2);
  assert.ok(f.queries.some(query => query.sql.includes("EXISTS") && query.sql.includes("ai_itrade_enterprise")));
  assert.equal(f.queries.some(query => /\bDISTINCT\b/i.test(query.sql) && /FOR SHARE/i.test(query.sql)), false);
  assert.equal(f.queries.some(query => query.sql.includes("SELECT g.id FROM public.admin_workspace_grant")), false);
  f.setReplies([{ total: 1, items: [memberRow()] }]);
  assert.equal((await f.service.members(request(), "enterprise-A", {})).total, 1);
  const denied = fixture({ grants: [], superAdmin: true, permission: false });
  await assert.rejects(denied.service.directory(request(), {}), ForbiddenException);
});
test("Client identity, mixed SysUser identity and expired sessions fail closed", async () => {
  const f = fixture();
  for (const bad of [{ clientSession: { memberId: "sys-admin" } }, { ...request(), user: { id: "member-A" } }, { ...request(), adminSession: { ...claims, sessionId: "../x" } }]) {
    await assert.rejects(f.service.directory(bad as AdminRequest, {}), UnauthorizedException);
  }
  assert.equal(f.queries.length, 0);
  await assert.rejects(fixture({ sessionValid: false }).service.directory(request(), {}), UnauthorizedException);
  await assert.rejects(fixture({ plugin: false }).service.directory(request(), {}), NotFoundException);
});
test("post-read grant/session/permission/plugin/mapping changes discard data, rollback success audit", async () => {
  for (const change of ["revoke", "expire", "deny", "disable", "unmap"] as const) {
    const f = fixture();
    await assert.rejects(f.adapter.run(request(), { enterpriseId: "enterprise-A", action: "members" }, async () => { f[change](); return { SECRET: "never returned" }; }));
    assert.equal(f.committed, false); assert.equal(f.rolledBack, true); assert.equal(f.txAudits.length, 0); assert.equal(f.failures.length, 1);
    assert.ok(!JSON.stringify(f.failures).includes("SECRET"));
  }
});
test("successful audit failure rolls back; rejection audit failure stays 503", async () => {
  const f = fixture({ auditFail: true });
  await assert.rejects(f.adapter.run(request(), { enterpriseId: "enterprise-A", action: "enterprise" }, async () => "saved"), ServiceUnavailableException);
  assert.equal(f.rolledBack, true); assert.equal(f.committed, false); assert.equal(f.failures.length, 1);
  await assert.rejects(fixture({ permission: false, failureAuditFail: true }).service.directory(request(), {}), ServiceUnavailableException);
});
test("member count/page SQL shares one snapshot, stable ordering, active relationship and original enterprise/Workspace constraints", async () => {
  const f = fixture(); f.setReplies([{ total: 21, items: [memberRow("member-last", "disabled")] }]);
  const result = await f.service.members(request(), "enterprise-A", { page: "2" });
  assert.equal(result.total, 21); assert.equal(result.page, 2); assert.equal(result.items[0].accountStatus, "disabled");
  assert.equal(result.items[0].membershipStatus, "active"); assert.equal(result.items[0].synthetic, null);
  const sql = f.queries.find(query => query.sql.includes("WITH scoped"))!;
  for (const fragment of ["m.status='active'", "m.disabled_at IS NULL", "m.removed_at IS NULL", "m.deleted_at IS NULL", "u.deleted_at IS NULL", "e.project_id=", "e.workspace_id=", 'ORDER BY "joinedAt","memberId"', "count(*)::int", "jsonb_agg"]) assert.ok(sql.sql.includes(fragment), fragment);
  assert.ok(!sql.sql.includes("u.status='active'") && !sql.sql.includes("password") && !sql.sql.includes("email") && !sql.sql.includes("mobile"));
  assert.ok(sql.values.includes("project-A") && sql.values.includes("enterprise-A") && sql.values.includes("workspace-A") && sql.values.includes(20));
});
test("empty pages retain real totals; whitelist serializers strip sensitive fields and canonicalize nullable dates", async () => {
  const f = fixture();
  f.setReplies([{ total: 21, items: [] }]);
  assert.deepEqual(await f.service.members(request(), "enterprise-A", { page: "3" }), { total: 21, items: [], page: 3, pageSize: 20 });
  f.setReplies([{ total: 1, items: [{ ...memberRow(), username: "secret@example.test", email: "SECRET", mobile: "SECRET", passwordHash: "SECRET", tokenVersion: 99 }] }]);
  const row = (await f.service.members(request(), "enterprise-A", {})).items[0];
  assert.deepEqual(Object.keys(row).sort(), ["accountCode", "accountCreatedAt", "accountStatus", "displayName", "joinedAt", "lastLoginAt", "memberId", "membershipStatus", "synthetic"].sort());
  assert.equal(row.accountCode, row.memberId); assert.equal(row.lastLoginAt, null); assert.equal(row.joinedAt, time.toISOString());
  assert.ok(!JSON.stringify(row).includes("SECRET"));
});
test("storage and malformed snapshots fail closed instead of fabricating empty success", async () => {
  for (const value of [new Error("SECRET"), [], [{ total: "1", items: [] }], [{ total: 0, items: null }], [{ total: 1, items: [{ ...memberRow(), joinedAt: null }] }]]) {
    const f = fixture(); f.setReplies(value);
    await assert.rejects(f.service.members(request(), "enterprise-A", {}), ServiceUnavailableException);
    assert.equal(f.committed, false);
  }
});
test("controller declares only GET, independent permission and original guards/filter envelope; guard/DTO rejection audits once", async () => {
  assert.equal(Reflect.getMetadata("path", EnterpriseLedgerController), "admin/plugins/ai-itrade/enterprise-ledger");
  assert.deepEqual(Reflect.getMetadata("__guards__", EnterpriseLedgerController).map((item: { name: string }) => item.name),
    ["EnterpriseLedgerEntryGuard", "ITradePrivateGuard", "ITradeAdminGuard", "PluginEnabledGuard"]);
  for (const name of ["directory", "enterprise", "members"] as const) {
    const method = EnterpriseLedgerController.prototype[name];
    assert.equal(Reflect.getMetadata("method", method), 0);
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, method), [ENTERPRISE_LEDGER_PERMISSION]);
    assert.deepEqual(Reflect.getMetadata("__headers__", method), [{ name: "Cache-Control", value: "private, no-store" }]);
  }
  const f = fixture(), req = request(); let output = "";
  const response = { statusCode: 0, setHeader: () => {}, end: (value: string) => { output = value; } };
  const host = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => response }), getHandler: () => EnterpriseLedgerController.prototype.members };
  new EnterpriseLedgerEntryGuard().canActivate(host as unknown as ExecutionContext);
  await new EnterpriseLedgerExceptionFilter(f.adapter).catch(new BadRequestException("SECRET"), host as unknown as ExecutionContext);
  assert.equal(f.failures.length, 1); assert.equal(response.statusCode, 400); assert.equal(JSON.parse(output).success, false); assert.ok(!output.includes("SECRET"));
});
test("SQL repository cannot obtain grants or create shadow member records", () => {
  const repository = new EnterpriseLedgerRepository();
  assert.deepEqual(Object.getOwnPropertyNames(Object.getPrototypeOf(repository)).sort(), ["constructor", "directory", "enterprise", "members"]);
});
