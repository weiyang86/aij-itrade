import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { PATH_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import type { AdminRequest } from "../../../auth/auth.types";
import { AUTHENTICATED_ADMIN_KEY } from "../../../common/decorators/authenticated-admin.decorator";
import { AdminAuthorizationGuard } from "../../../common/guards/admin-authorization.guard";
import { PermissionsGuard, permissionRequirements } from "../../../common/guards/permissions.guard";
import { AuditQueryService } from "../../../audit-log/audit-query.service";
import { AuditQueryDto } from "../../../audit-log/dto";
import { BUSINESS_AUDIT_KINDS, BUSINESS_AUDIT_PERMISSION, PLATFORM_AUDIT_PERMISSION, type AuditOwnerRow, type BusinessAuditKind } from "./contracts";
import { auditDirectoryQuery, auditQuery } from "./dto";
import { EnterpriseBusinessAuditController } from "./enterprise-business-audit.controller";
import { EnterpriseBusinessAuditService } from "./enterprise-business-audit.service";
import { generateBusinessAuditSamples, sampleQuery, sampleRow } from "./generate-contract-samples";
import type { BusinessAuditTrustedScope, EnterpriseBusinessAuditOwner } from "./owner.port";
import { BUSINESS_AUDIT_ACTIONS, BUSINESS_AUDIT_RESOURCE_TYPES, businessAuditDetailSql, businessAuditListSql } from "./queries";
import { serializeAuditPage, serializeAuditRow } from "./serializer";

const kinds = Object.keys(BUSINESS_AUDIT_KINDS) as BusinessAuditKind[];
const scope = { tx: {}, projectId: "project-sample", workspaceId: "workspace-sample", enterpriseId: "enterprise-sample",
  actorSysUserId: "sysuser-sample", correlationId: "request-cid" } as BusinessAuditTrustedScope;
const request = { user: { id: "sysuser-sample" } } as AdminRequest;

test("DTO defaults to seven days, ISO UTC and bounded pages; timezone offsets normalize", () => {
  const q = auditQuery({ enterpriseId: "enterprise-sample" }, new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual(q, { ...sampleQuery, page: 1, pageSize: 20 });
  assert.equal(auditQuery({ ...q, from: "2026-11-24T08:00:00+08:00", page: "10000", pageSize: "50" }).from, q.from);
  assert.doesNotThrow(() => auditQuery({ ...q, from: "2026-09-02T00:00:00Z" }));
  assert.ok(Object.isFrozen(q));
});
test("DTO rejects arbitrary scope/filter injection, unbounded/ambiguous dates and invalid exact IDs", () => {
  for (const extra of [{ workspaceId: "other" }, { projectId: "other" }, { where: {} }, { kind: "trade-document" },
    { module: "auth" }, { action: "all" }, { userId: "victim" }, { resourceType: "auth" }, { page: 10001 }, { pageSize: 51 },
    { page: "1e2" }, { page: 0 }, { status: "error" }, { from: "2026-02-30T00:00:00Z" }, { from: "2026-12-01" },
    { from: "2026-12-01T00:00:00Z" }, { from: "2026-09-01T23:59:59Z" }, { to: "bad" }, { resourceId: "x%" }, { correlationId: "cid*" }]) {
    assert.throws(() => auditQuery({ ...sampleQuery, ...extra }));
  }
  for (const input of [null, [], "", Object.create({ enterpriseId: "enterprise-sample" })]) assert.throws(() => auditQuery(input));
  assert.throws(() => auditDirectoryQuery({ workspaceId: "other" }));
});
for (const kind of kinds) test(`${kind}: list/detail share exact scope, CID/object equality and bound original joins`, () => {
  const q = auditQuery({ ...sampleQuery, resourceId: "exact-object", correlationId: "exact-cid", status: "failed", page: 3, pageSize: 50 });
  const list = businessAuditListSql(scope, kind, q), detail = businessAuditDetailSql(scope, kind, q, "exact-audit");
  const listScope = list.sql.slice(0, list.sql.lastIndexOf(")\n    SELECT (SELECT count"));
  const detailScope = detail.sql.slice(0, detail.sql.lastIndexOf(") SELECT * FROM eligible"));
  assert.equal(listScope, detailScope);
  assert.deepEqual(list.values.slice(0, -2), detail.values.slice(0, -1));
  for (const sql of [list.sql, detail.sql]) {
    assert.match(sql, /a\.module='ai-itrade-business'/);
    assert.match(sql, /a\.workspace_id=\?/);
    assert.match(sql, /request_summary->>'projectId'=\?/);
    assert.match(sql, /request_summary->>'enterpriseId'=\?/);
    assert.match(sql, /r\.project_id=\?.*r\.enterprise_id=\?/s);
    assert.match(sql, /e\.workspace_id=\?/);
    assert.match(sql, /a\.resource_id=\?/);
    assert.match(sql, /request_summary->>'correlationId'=\?/);
    assert.match(sql, /AT TIME ZONE 'UTC' >= \?::timestamptz/);
    assert.match(sql, /AT TIME ZONE 'UTC' < \?::timestamptz/);
    assert.doesNotMatch(sql, /LIKE|ILIKE|ai-itrade-admin|before_data|after_data|error_message|user_name/i);
    assert.ok(!sql.includes("exact-cid") && !sql.includes("exact-object"));
  }
  assert.ok(list.values.includes("exact-cid") && list.values.includes("exact-object"));
  assert.ok(list.values.includes(scope.projectId) && list.values.includes(scope.enterpriseId));
  assert.ok(!list.values.some(v => typeof v === "string" && /ledger\.|business-audit|public-campaign-read|public-lead-access/.test(v)));
  if (kind === "marketing-campaign") {
    assert.match(list.sql, /request_summary->>'campaignId'=c\.id/);
    assert.match(list.sql, /a\.resource_id=p\.id/);
    assert.match(list.sql, /c\.source_record_id=p\.source_record_id/);
  }
  if (kind === "marketing-task-lead") {
    assert.match(list.sql, /request_summary->>'leadId'=l\.id/);
    assert.match(list.sql, /a\.resource_id=l\.id/);
    assert.match(list.sql, /p\.source_record_id=l\.source_record_id/);
    assert.ok(!list.values.includes("marketing-task.lead-submit"));
  }
  assert.throws(() => businessAuditListSql({ ...scope, enterpriseId: "foreign-enterprise" }, kind, q));
  assert.throws(() => businessAuditListSql(scope, kind, { ...q, where: {} } as never));
});

test("safe row has exact allowlist, mixed actor stays unclassified without email/name guessing", () => {
  const raw = { ...sampleRow("marketing-task"), requestSummary: { password: "secret" }, beforeData: "secret", afterData: "secret",
    message: "secret", headers: "secret", contacts: "secret", stack: "secret", rawPrompt: "secret", userName: "admin@example.test", identityType: "SysUser" };
  const row = serializeAuditRow(raw, "marketing-task", sampleQuery);
  assert.deepEqual(Object.keys(row), ["id", "createdAt", "module", "action", "status", "actor", "resourceType", "resourceId", "correlationId", "source"]);
  assert.equal(row.actor.identityType, "unclassified");
  assert.deepEqual(serializeAuditRow({ ...raw, actorId: "a@example.test" }, "marketing-task", sampleQuery).actor, { id: null, identityType: "unclassified" });
  assert.ok(!JSON.stringify(row).includes("secret"));
  assert.equal(row.source?.available, true);
});
test("serialization rejects wrong object/CID/kind/enterprise/time/action/status and malformed page", () => {
  const kind = "marketing-task", raw = sampleRow(kind);
  for (const extra of [{ sourceEnterpriseId: "foreign" }, { sourceKind: "trade-document" }, { status: "error" },
    { module: "ai-itrade-admin" }, { action: "ledger.list" }, { resourceType: "administrator" },
    { createdAt: sampleQuery.to }, { createdAt: "2026-11-23T00:00:00Z" }, { createdAt: "bad" }]) {
    assert.throws(() => serializeAuditRow({ ...raw, ...extra } as AuditOwnerRow, kind, sampleQuery));
  }
  assert.throws(() => serializeAuditRow(raw, kind, { ...sampleQuery, resourceId: "foreign" }));
  assert.throws(() => serializeAuditRow(raw, kind, { ...sampleQuery, correlationId: "foreign" }));
  assert.throws(() => serializeAuditPage({ items: [raw], total: 0 }, kind, sampleQuery));
  assert.throws(() => serializeAuditPage({ items: {} as never, total: 1 }, kind, sampleQuery));
  assert.deepEqual(serializeAuditPage({ items: [], total: 1 }, kind, { ...sampleQuery, page: 2 }).items, []);
});
function ownerFixture(failure?: "audit" | "recheck" | "missing" | "wrong-scope") {
  const calls: unknown[] = [];
  const owner: EnterpriseBusinessAuditOwner = {
    directory: async (_r, kind) => { calls.push(["directory", kind]); if (failure) throw new ServiceUnavailableException(); return { projectId: scope.projectId, enterprises: [] }; },
    run: async (_r, selection, operation) => {
      calls.push(["original-access", selection]);
      const result = await operation(failure === "wrong-scope" ? { ...scope, enterpriseId: "foreign" } : scope);
      calls.push("original-permissions-recheck");
      if (failure === "recheck") throw new ForbiddenException();
      calls.push("original-audit-commit");
      if (failure === "audit") throw new ServiceUnavailableException();
      return result;
    },
    listInTransaction: async (s, kind, q) => { assert.equal(s, scope); calls.push(["query", kind, q]); return { items: [sampleRow(kind)], total: 1 }; },
    detailInTransaction: async (s, kind, q, id) => { assert.equal(s, scope); calls.push(["query", kind, q, id]); return failure === "missing" ? null : sampleRow(kind); },
  };
  return { service: new EnterpriseBusinessAuditService(owner), calls };
}
test("adapter passes original transaction to list/detail with identical normalized filters and no early response", async () => {
  for (const kind of kinds) {
    const f = ownerFixture(), list = await f.service.list(request, kind, sampleQuery);
    const detail = await f.service.detail(request, kind, sampleRow(kind).id, sampleQuery);
    assert.deepEqual(detail, list.items[0]);
    assert.equal(list.scope.kind, kind);
    assert.deepEqual((f.calls[1] as unknown[])[2], (f.calls[5] as unknown[])[2]);
    assert.deepEqual(f.calls[2], "original-permissions-recheck");
    assert.deepEqual(f.calls[3], "original-audit-commit");
  }
  for (const reason of ["audit", "recheck", "wrong-scope"] as const) {
    const f = ownerFixture(reason);
    await assert.rejects(async () => f.service.list(request, "marketing-task", sampleQuery));
    await assert.rejects(async () => f.service.detail(request, "marketing-task", sampleRow("marketing-task").id, sampleQuery));
  }
  await assert.rejects(async () => ownerFixture("missing").service.detail(request, "marketing-task", "missing", sampleQuery), /Audit record unavailable/);
});
test("directory passes the chosen kind, supports empty grants and propagates original audit failure", async () => {
  const f = ownerFixture();
  assert.deepEqual(await f.service.directory(request, "marketing-task-lead", {}), { projectId: scope.projectId, enterprises: [] });
  assert.deepEqual(f.calls, [["directory", "marketing-task-lead"]]);
  await assert.rejects(() => ownerFixture("audit").service.directory(request, "marketing-task-lead", {}), ServiceUnavailableException);
  await assert.rejects(() => f.service.directory(request, "marketing-task-lead", { workspaceId: "other" }));
});

test("all twelve static routes execute original global Admin guard with BOTH audits AND one domain permission", async () => {
  const reflector = new Reflector(), controller = EnterpriseBusinessAuditController;
  assert.equal(Reflect.getMetadata(PATH_METADATA, controller), "admin/plugins/ai-itrade/business-audit");
  const handlers = Object.getOwnPropertyNames(controller.prototype).filter(name => name !== "constructor");
  assert.equal(handlers.length, 12);
  for (const name of handlers) {
    const handler = controller.prototype[name as keyof EnterpriseBusinessAuditController];
    const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
    const kind = path.split("/")[0] as BusinessAuditKind;
    const required = [PLATFORM_AUDIT_PERMISSION, BUSINESS_AUDIT_PERMISSION, BUSINESS_AUDIT_KINDS[kind].permission];
    assert.deepEqual(permissionRequirements(reflector, handler, controller), required);
    assert.equal(Reflect.getMetadata(AUTHENTICATED_ADMIN_KEY, handler), undefined);
    assert.equal(Reflect.getMetadata(AUTHENTICATED_ADMIN_KEY, controller), undefined);
    for (const missing of [undefined, ...required]) {
      const calls: string[] = [];
      const granted = required.filter(code => code !== missing);
      const permissions = new PermissionsGuard(reflector, { requirePermissions: async (_id: string, actual: string[]) => {
        calls.push("permissions"); assert.deepEqual(actual, required);
        if (actual.some(code => !granted.includes(code))) throw new ForbiddenException();
      } } as never);
      const guard = new AdminAuthorizationGuard(reflector, { canActivate: async () => { calls.push("jwt"); return true; } } as never, permissions);
      const ctx = { getClass: () => controller, getHandler: () => handler, switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
      if (missing) await assert.rejects(() => guard.canActivate(ctx), ForbiddenException);
      else assert.equal(await guard.canActivate(ctx), true);
      assert.deepEqual(calls, ["jwt", "permissions"]);
    }
  }
  assert.equal(new Set(kinds.map(kind => BUSINESS_AUDIT_KINDS[kind].permission)).size, 4);
});

test("original platform AuditQueryService list/detail still default workspaceId:null", async () => {
  const queries: unknown[] = [];
  const tx = { auditLog: { count: async (q: unknown) => { queries.push(q); return 0; }, findMany: async (q: unknown) => { queries.push(q); return []; },
    findFirst: async (q: unknown) => { queries.push(q); return null; } } };
  const original = new AuditQueryService({ $transaction: async (op: (t: typeof tx) => unknown) => op(tx) } as never,
    { database: (op: () => unknown) => op() } as never, { authorizeInTransaction: async () => undefined } as never);
  await original.list(new AuditQueryDto(), "sysuser-sample");
  await assert.rejects(() => original.detail("audit-sample", "sysuser-sample"));
  for (const query of queries) assert.equal((query as { where: { workspaceId: unknown } }).where.workspaceId, null);
});
test("producer sample JSON exactly matches actual serializer/global envelope/error filter output", async () => {
  const generated = await generateBusinessAuditSamples();
  assert.deepEqual(JSON.parse(readFileSync(join(__dirname, "contract-samples.json"), "utf8")), generated);
  for (const kind of kinds) {
    assert.ok(BUSINESS_AUDIT_ACTIONS[kind].length > 0);
    assert.ok(BUSINESS_AUDIT_RESOURCE_TYPES[kind].length > 0);
  }
});
