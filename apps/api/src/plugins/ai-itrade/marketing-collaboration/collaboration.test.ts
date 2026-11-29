import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { RequestMethod } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CollaborationMutationDto, CollaborationQueryDto, collaborationInput } from "./collaboration.dto";
import { MarketingCollaborationController } from "./collaboration.controller";
import { MarketingCollaborationService, collaborationRevision } from "./collaboration.service";

const request = { headers: { origin: "http://127.0.0.1:3655", "sec-fetch-site": "same-origin" } } as ClientRequest;
const query = { enterpriseId: "enterprise-A" };
const stamp = "2026-11-30T00:00:00.000Z";
const body = (revision: string) => ({ ...query, expectedRevision: revision });
type Row = { memberId: string; createdAt: string };
type Call = { sql: string; values: unknown[]; kind: "query" | "execute" };
/** A transactional port fixture only, never represented as database or real Gate acceptance. */
function fixture(initial: Row[] = []) {
  let rows = structuredClone(initial), auditFails = false, denied = false, parentExists = true;
  let scopePatch: Partial<BusinessScope> = {};
  let queue = Promise.resolve();
  const candidates = new Map([["member-B", "协作乙"], ["member-C", "协作丙"]]);
  const calls: Call[] = [], events: { action: string; selection: Parameters<BusinessAccessPort["run"]>[2] }[] = [], audits: string[] = [];
  const access: BusinessAccessPort = { async run(_r, action, selection, operation) {
    events.push({ action, selection });
    const previous = queue;
    let release!: () => void; queue = new Promise<void>(resolve => { release = resolve; });
    await previous;
    const working = structuredClone(rows);
    try {
      if (denied) throw new ForbiddenException();
      const invoke = async (kind: Call["kind"], statement: Prisma.Sql | TemplateStringsArray, ...raw: unknown[]) => {
        const sql = Array.isArray(statement) ? statement.join("?") : (statement as Prisma.Sql).sql;
        const values = Array.isArray(statement) ? raw : (statement as Prisma.Sql).values;
        calls.push({ sql, values, kind });
        if (sql.includes("FROM public.ai_itrade_scoped_record r")) return parentExists ? [{ id: "record-A", title: "合成营销任务", revision: 3, ownerMemberId: "owner-A" }] : [];
        if (sql.includes("FROM public.ai_itrade_member_home h")) {
          const single = sql.includes("AND u.id=?") ? values.at(-1) : undefined;
          return [...candidates].filter(([id]) => single === undefined || single === id).map(([memberId, displayName]) => ({ memberId, displayName }));
        }
        if (sql.includes("FROM public.ai_itrade_record_assignment") && kind === "query") return structuredClone(working);
        if (sql.includes("INSERT INTO public.ai_itrade_record_assignment")) {
          assert.deepEqual(values.slice(0, 3), ["project-A", "enterprise-A", "record-A"]);
          assert.ok(sql.includes("ON CONFLICT (record_id, member_id) DO NOTHING"));
          working.push({ memberId: String(values[3]), createdAt: stamp }); return 1;
        }
        if (sql.includes("DELETE FROM public.ai_itrade_record_assignment")) {
          assert.deepEqual(values.slice(0, 3), ["project-A", "enterprise-A", "record-A"]);
          const at = working.findIndex(row => row.memberId === values[3]);
          if (at < 0) return 0; working.splice(at, 1); return 1;
        }
        throw new Error("Unexpected SQL: " + sql);
      };
      const tx = { $queryRaw: (s: Prisma.Sql | TemplateStringsArray, ...v: unknown[]) => invoke("query", s, ...v),
        $executeRaw: (s: Prisma.Sql | TemplateStringsArray, ...v: unknown[]) => invoke("execute", s, ...v) } as unknown as Prisma.TransactionClient;
      const scope: BusinessScope = { tx, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "manager-A",
        recordId: "record-A", role: "operator", recordVisibility: "enterprise", synthetic: true, ...scopePatch };
      const result = await operation(scope);
      // Models the original Gate's post-operation admission and SAME-tx success AuditLog.
      if (denied) throw new ForbiddenException();
      if (auditFails) throw new ServiceUnavailableException();
      audits.push(selection.event); rows = working; return result;
    } finally { release(); }
  } };
  return { service: new MarketingCollaborationService(access), access, calls, events, audits, candidates,
    rows: () => rows, failAudit: () => { auditFails = true; }, deny: () => { denied = true; },
    missingParent: () => { parentExists = false; }, patch: (value: Partial<BusinessScope>) => { scopePatch = value; } };
}

test("strict DTO and actual ValidationPipe reject authority/extra fields and malformed IDs/revisions", async () => {
  const valid = body("a".repeat(64));
  for (const input of [null, [], {}, { ...valid, memberId: "self" }, { ...valid, workspaceId: "foreign" }, { ...valid, event: "read" },
    { ...valid, expectedRevision: 1 }, { ...valid, expectedRevision: "A".repeat(64) }, { ...valid, expectedRevision: "a".repeat(63) }, { ...valid, enterpriseId: ["enterprise-A"] }]) {
    assert.throws(() => collaborationInput(CollaborationMutationDto, input), BadRequestException);
  }
  const pipe = new ValidationPipe({ expectedType: CollaborationMutationDto, whitelist: true, forbidNonWhitelisted: true, transform: true });
  await assert.rejects(pipe.transform({ ...valid, assignments: [] }, { type: "body" }), BadRequestException);
  assert.deepEqual({ ...collaborationInput(CollaborationQueryDto, query) }, query);
  for (const extra of [JSON.parse('{"constructor":"ignored-by-transformer"}'), JSON.parse('{"__proto__":{"role":"admin"}}')]) {
    assert.throws(() => collaborationInput(CollaborationMutationDto, { ...valid, ...extra }), BadRequestException);
    assert.throws(() => collaborationInput(CollaborationQueryDto, { ...query, ...extra }), BadRequestException);
  }
  const f = fixture();
  assert.throws(() => f.service.read(request, "bad/path", query), BadRequestException);
  assert.throws(() => f.service.assign(request, "record-A", "bad/member", valid), BadRequestException);
  assert.equal(f.events.length, 0);
});

test("revision uses all original member IDs and millisecond creation times, independent of order", () => {
  const rows = [{ memberId: "member-C", createdAt: stamp }, { memberId: "member-B", createdAt: stamp }];
  assert.match(collaborationRevision(rows), /^[a-f0-9]{64}$/);
  assert.equal(collaborationRevision(rows), collaborationRevision([...rows].reverse()));
  assert.notEqual(collaborationRevision(rows), collaborationRevision(rows.slice(1)));
  assert.notEqual(collaborationRevision(rows), collaborationRevision([{ ...rows[0], createdAt: "2026-11-30T00:00:00.001Z" }, rows[1]]));
});

test("read/members select fixed original Gate events and only necessary current-company member fields", async () => {
  const f = fixture([{ memberId: "retired", createdAt: stamp }]);
  const snapshot = await f.service.read(request, "record-A", query);
  assert.deepEqual(snapshot.assignees, [{ memberId: "retired", displayName: null, available: false, createdAt: stamp }]);
  assert.equal(snapshot.revision, collaborationRevision(f.rows()));
  const members = await f.service.members(request, "record-A", query);
  assert.deepEqual(members.members, [{ memberId: "member-B", displayName: "协作乙" }, { memberId: "member-C", displayName: "协作丙" }]);
  assert.deepEqual(f.events.map(e => [e.action, e.selection.event, e.selection.recordId]), [
    ["view", "marketing-task.collaboration-read", "record-A"], ["view", "marketing-task.collaboration-members", "record-A"]]);
  for (const call of f.calls.filter(c => c.sql.includes("FROM public.ai_itrade_member_home h"))) {
    for (const guard of ["h.home_enterprise_id=", "u.email_verified_at IS NOT NULL", "m.disabled_at IS NULL", "m.removed_at IS NULL", "g.deleted_at IS NULL",
      "p.code='workspace.context.read'", "r.code IN ('ai-itrade-admin','ai-itrade-operator','ai-itrade-user')", "FOR SHARE OF h,u,w,m,r,g,p"]) assert.ok(call.sql.includes(guard), guard);
    assert.ok(!/u\.(email|mobile|password_hash|token_version)\s+AS/i.test(call.sql));
    assert.ok(call.values.includes("enterprise-A") && call.values.includes("workspace-A") && call.values.includes("owner-A") && call.values.includes("manager-A"));
  }
});

test("assign/revoke naturally idempotent; conflicting real set changes return 409 without writes", async () => {
  const f = fixture(), initial = collaborationRevision([]);
  const assigned = await f.service.assign(request, "record-A", "member-B", body(initial));
  assert.equal(assigned.changed, true); assert.notEqual(assigned.revision, initial);
  const duplicate = await f.service.assign(request, "record-A", "member-B", body(initial));
  assert.equal(duplicate.changed, false); assert.equal(duplicate.revision, assigned.revision);
  await assert.rejects(f.service.assign(request, "record-A", "member-C", body(initial)), ConflictException);
  await assert.rejects(f.service.revoke(request, "record-A", "member-B", body(initial)), ConflictException);
  const absent = await f.service.revoke(request, "record-A", "member-C", body(initial)); assert.equal(absent.changed, false);
  const removed = await f.service.revoke(request, "record-A", "member-B", body(assigned.revision));
  assert.equal(removed.changed, true); assert.equal(removed.revision, initial);
  assert.equal((await f.service.revoke(request, "record-A", "member-B", body(assigned.revision))).changed, false);
  assert.equal(f.calls.filter(c => c.kind === "execute").length, 2);
  assert.deepEqual(f.events.filter(e => e.action === "operate").map(e => e.selection.event), ["marketing-task.collaboration-assign", "marketing-task.collaboration-assign",
    "marketing-task.collaboration-assign", "marketing-task.collaboration-revoke", "marketing-task.collaboration-revoke", "marketing-task.collaboration-revoke", "marketing-task.collaboration-revoke"]);
});

test("same-parent serialized concurrent writes: distinct targets conflict, duplicate set converges", async () => {
  const f = fixture(), revision = collaborationRevision([]);
  const both = await Promise.allSettled([f.service.assign(request, "record-A", "member-B", body(revision)), f.service.assign(request, "record-A", "member-C", body(revision))]);
  assert.equal(both.filter(r => r.status === "fulfilled").length, 1);
  const rejected = both.find(r => r.status === "rejected"); assert.ok(rejected?.status === "rejected" && rejected.reason instanceof ConflictException);
  assert.equal(f.rows().length, 1);
  const duplicate = fixture();
  const results = await Promise.all([duplicate.service.assign(request, "record-A", "member-B", body(revision)), duplicate.service.assign(request, "record-A", "member-B", body(revision))]);
  assert.deepEqual(results.map(v => v.changed), [true, false]); assert.equal(duplicate.rows().length, 1);
  const parent = f.calls.findIndex(c => c.sql.includes("FROM public.ai_itrade_scoped_record r"));
  const target = f.calls.findIndex(c => c.sql.includes("FROM public.ai_itrade_member_home h"));
  const write = f.calls.findIndex(c => c.kind === "execute");
  assert.ok(parent < target && target < write); assert.ok(f.calls[parent].sql.includes("FOR UPDATE OF r"));
});

test("invalid/currently revoked targets, self, owner, ordinary user and mismatched parent fail closed", async () => {
  for (const memberId of ["manager-A", "owner-A", "unknown", "cross-company", "inactive"]) {
    const f = fixture(); await assert.rejects(f.service.assign(request, "record-A", memberId, body(collaborationRevision([]))), ForbiddenException);
    assert.equal(f.rows().length, 0); assert.equal(f.calls.filter(c => c.kind === "execute").length, 0);
  }
  const user = fixture(); user.patch({ role: "user" });
  await assert.rejects(user.service.read(request, "record-A", query), ForbiddenException); assert.equal(user.calls.length, 0);
  const foreign = fixture(); foreign.patch({ recordId: "record-B" });
  await assert.rejects(foreign.service.members(request, "record-A", query), ForbiddenException);
  const missing = fixture(); missing.missingParent();
  await assert.rejects(missing.service.read(request, "record-A", query), NotFoundException);
  const invalid = fixture([{ memberId: "inactive", createdAt: stamp }]);
  await assert.rejects(invalid.service.assign(request, "record-A", "inactive", body("a".repeat(64))), ForbiddenException);
  assert.equal((await invalid.service.revoke(request, "record-A", "inactive", body(collaborationRevision(invalid.rows())))).changed, true);
  assert.equal(invalid.rows().length, 0);
});

test("Gate denial and same-transaction audit failure never return success or retain assignment changes", async () => {
  const f = fixture(); f.failAudit();
  await assert.rejects(f.service.assign(request, "record-A", "member-B", body(collaborationRevision([]))), ServiceUnavailableException);
  assert.deepEqual(f.rows(), []); assert.deepEqual(f.audits, []);
  const denied = fixture(); denied.deny();
  await assert.rejects(denied.service.revoke(request, "record-A", "member-B", body(collaborationRevision([]))), ForbiddenException);
  assert.equal(denied.calls.length, 0);
});

test("controller freezes paths, HTTP verbs, original EntryAudit and Origin before mutations", async () => {
  const f = fixture(), controller = new MarketingCollaborationController(f.service, new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  assert.equal(Reflect.getMetadata(PATH_METADATA, MarketingCollaborationController), "client/plugins/ai-itrade/marketing-tasks/:recordId/collaboration");
  for (const [method, verb, action] of [["read", RequestMethod.GET, "view"], ["members", RequestMethod.GET, "view"], ["assign", RequestMethod.PUT, "operate"], ["revoke", RequestMethod.DELETE, "operate"]] as const) {
    const handler = MarketingCollaborationController.prototype[method];
    assert.equal(Reflect.getMetadata(METHOD_METADATA, handler), verb);
    assert.deepEqual(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, handler), { kind: "marketing-task", action, event: "marketing-task.collaboration-" + method });
  }
  for (const headers of [{ origin: "http://foreign.test" }, { origin: "http://127.0.0.1:3655", "sec-fetch-site": "cross-site" }, {}]) {
    const req = { headers } as ClientRequest;
    assert.throws(() => controller.assign(req, "record-A", "member-B", body("a".repeat(64))), ForbiddenException);
    assert.throws(() => controller.revoke(req, "record-A", "member-B", body("a".repeat(64))), ForbiddenException);
  }
  assert.equal(f.events.length, 0);
});
