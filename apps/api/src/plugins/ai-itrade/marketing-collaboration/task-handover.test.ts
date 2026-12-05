import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { HandoverMutationDto, collaborationInput } from "./collaboration.dto";
import { MarketingTaskHandover } from "./task-handover";
import { MarketingCollaborationController } from "./collaboration.controller";
import { MarketingCollaborationService } from "./collaboration.service";
import type { HandoverScope } from "./handover.types";

const request = { headers: { origin: "http://127.0.0.1:3655","sec-fetch-site": "same-origin" } } as ClientRequest;
const query = { enterpriseId: "enterprise-A" };
const body = { ...query,memberId: "member-B",expectedRevision: 1 };
type SqlCall = { text: string; values: unknown[] };
type AuditEntry = { beforeData: { responsibleMemberId: string; revision: number }; afterData: { responsibleMemberId: string; revision: number }; userId: string; createdAt: Date };

function fixture() {
  const state = { memberId: "creator-A",recordId: "task-A",assignAuthorized: false,denied: false,auditFail: false,
    responsibleId: "creator-A",revision: 1,assignments: ["existing-C"],history: [] as AuditEntry[],commits: 0 };
  const candidates = new Map([["member-B","成员乙"],["creator-A","创建人甲"]]);
  const calls: SqlCall[] = [],events: string[] = [];
  let queue = Promise.resolve();
  const access: BusinessAccessPort = { async run(_request,_action,selection,operation) {
    const previous = queue; let release!: () => void; queue = new Promise<void>(resolve => { release = resolve; }); await previous;
    const working = structuredClone(state); events.push(selection.event);
    try {
      if (state.denied) throw new ForbiddenException();
      const invoke = async (statement: Prisma.Sql | TemplateStringsArray,...values: unknown[]) => {
        const call = { text: Array.isArray(statement) ? statement.join("?") : (statement as Prisma.Sql).sql,
          values: Array.isArray(statement) ? values : (statement as Prisma.Sql).values }; calls.push(call);
        if (call.text.includes("FROM ai_itrade_scoped_record record")) return [{ id: "task-A",title: "合成产品活动",creatorId: "creator-A",creatorName: "创建人甲",
          responsibleId: working.responsibleId,responsibleName: candidates.get(working.responsibleId) ?? null,responsibilityRevision: working.revision }];
        if (call.text.includes("FROM ai_itrade_member_home home")) {
          const selected = call.text.includes("AND member.id=?") ? call.values.at(-1) : null;
          return [...candidates].filter(([memberId]) => memberId !== working.responsibleId && (!selected || memberId === selected)).map(([memberId,displayName]) => ({ memberId,displayName }));
        }
        if (call.text.includes("INSERT INTO ai_itrade_record_assignment")) {
          const memberId = String(call.values[3]); if (working.assignments.includes(memberId)) return 0;
          working.assignments.push(memberId); return 1;
        }
        if (call.text.includes("UPDATE ai_itrade_marketing_task")) {
          if (working.revision !== call.values[3]) return 0;
          working.responsibleId = String(call.values[0]); working.revision++; return 1;
        }
        throw new Error("Unexpected SQL: " + call.text);
      };
      const scope: HandoverScope = { tx: { $queryRaw: invoke,$executeRaw: invoke,auditLog: {
        create: async ({ data }: { data: Omit<AuditEntry,"createdAt"> }) => { if (state.auditFail) throw new ServiceUnavailableException(); working.history.unshift({ ...data,createdAt: new Date() }); },
        findMany: async () => working.history,
      } } as unknown as Prisma.TransactionClient,projectId: "project-A",enterpriseId: "enterprise-A",workspaceId: "workspace-A",
      memberId: state.memberId,role: "user",recordVisibility: "own-or-assigned",synthetic: true,recordId: state.recordId,assignAuthorized: state.assignAuthorized };
      const result = await operation(scope);
      if (state.auditFail) throw new ServiceUnavailableException();
      state.assignments = working.assignments; state.history = working.history; state.responsibleId = working.responsibleId; state.revision = working.revision; state.commits++;
      return result;
    } finally { release(); }
  } };
  return { state,calls,events,candidates,access,service: new MarketingTaskHandover(access) };
}

test("handover DTO rejects caller permissions and forged provenance", () => {
  for (const patch of [{ expectedRevision: "1" },{ expectedRevision: 0 },{ assignAuthorized: true },{ creatorId: "fake" },{ responsibleId: "fake" },{ workspaceId: "foreign" }]) {
    assert.throws(() => collaborationInput(HandoverMutationDto,{ ...body,...patch }),BadRequestException);
  }
});

test("creator with operate hands over with CAS, original assignment and audit owners preserve creator and previous grants", async () => {
  const result = fixture();
  const before = await result.service.read(request,"task-A",query); assert.equal(before.creator.memberId,before.responsible.memberId);
  const after = await result.service.confirm(request,"task-A",body);
  assert.equal(after.creator.memberId,"creator-A"); assert.equal(after.responsible.memberId,"member-B"); assert.equal(after.revision,2);
  assert.deepEqual(result.state.assignments,["existing-C","member-B"]); assert.equal(result.state.history.length,1);
  assert.equal(after.history[0].actorMemberId,"creator-A"); assert.equal(after.history[0].fromMemberId,"creator-A");
  assert.ok(result.calls.some(call => call.text.includes("FOR UPDATE OF record,task")));
  assert.equal(result.calls.some(call => /DELETE|UPDATE ai_itrade_scoped_record|UPDATE ai_agent_run|client_workspace.*INSERT/.test(call.text)),false);
  const target = result.calls.find(call => call.text.includes("FROM ai_itrade_member_home home"))!;
  for (const clause of ["home.home_enterprise_id=","membership.disabled_at IS NULL","member.email_verified_at IS NOT NULL",
    "operate_permission.code='plugin.ai-itrade.enterprise.operate'","context_permission.code='workspace.context.read'","FOR SHARE OF home,member"]) assert.ok(target.text.includes(clause));
  const update = result.calls.find(call => call.text.includes("UPDATE ai_itrade_marketing_task"))!;
  assert.match(update.text,/responsibility_revision=/); assert.doesNotMatch(update.text,/SET revision|\bdraft=|\bupdated_by=/);
});

test("current responsible or explicit assign authority may hand over; unrelated assigned actor and foreign parent cannot", async () => {
  const responsible = fixture(); responsible.state.responsibleId = "member-B"; responsible.state.memberId = "member-B";
  assert.equal((await responsible.service.confirm(request,"task-A",{ ...body,memberId: "creator-A" })).responsible.memberId,"creator-A");
  const assigner = fixture(); assigner.state.memberId = "assigner-C"; assigner.state.assignAuthorized = true;
  await assigner.service.confirm(request,"task-A",body);
  const unrelated = fixture(); unrelated.state.memberId = "existing-C";
  await assert.rejects(unrelated.service.confirm(request,"task-A",body),ForbiddenException); assert.equal(unrelated.state.revision,1);
  const foreign = fixture(); foreign.state.recordId = "other";
  await assert.rejects(foreign.service.confirm(request,"task-A",body),ForbiddenException); assert.equal(foreign.calls.length,0);
  const denied = fixture(); denied.state.denied = true;
  await assert.rejects(denied.service.confirm(request,"task-A",body),ForbiddenException); assert.equal(denied.calls.length,0);
});

test("handover stale CAS, concurrent replay, inactive target and audit failure return no committed responsibility change", async () => {
  const concurrent = fixture();
  const results = await Promise.allSettled([concurrent.service.confirm(request,"task-A",body),concurrent.service.confirm(request,"task-A",body)]);
  assert.equal(results.filter(result => result.status === "fulfilled").length,1);
  assert.ok(results.some(result => result.status === "rejected" && result.reason instanceof ConflictException)); assert.equal(concurrent.state.history.length,1);
  const inactive = fixture(); inactive.candidates.delete("member-B");
  await assert.rejects(inactive.service.confirm(request,"task-A",body),ForbiddenException); assert.equal(inactive.state.revision,1);
  const audit = fixture(); audit.state.auditFail = true;
  await assert.rejects(audit.service.confirm(request,"task-A",body),ServiceUnavailableException);
  assert.equal(audit.state.revision,1); assert.deepEqual(audit.state.assignments,["existing-C"]); assert.equal(audit.state.history.length,0);
});

test("handover controller preserves browser Origin rejection before the business transaction", () => {
  const result = fixture(); const controller = new MarketingCollaborationController(new MarketingCollaborationService(result.access),new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  assert.throws(() => controller.handoverConfirm({ headers: { origin: "https://foreign.invalid" } } as ClientRequest,"task-A",body),ForbiddenException);
  assert.equal(result.events.length,0);
});
