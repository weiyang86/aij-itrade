import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { CollaborationQueryDto, HandoverMutationDto, collaborationId, collaborationInput } from "./collaboration.dto";
import { handoverCandidates } from "./handover-candidates";
import type { HandoverScope, HandoverSnapshot } from "./handover.types";

type HandoverParent = { id: string; title: string; creatorId: string; creatorName: string | null;
  responsibleId: string; responsibleName: string | null; responsibilityRevision: number };
const allowed = (scope: HandoverScope, parent: HandoverParent) => scope.memberId === parent.creatorId
  || scope.memberId === parent.responsibleId || scope.assignAuthorized === true;

export class MarketingTaskHandover {
  constructor(private readonly access: BusinessAccessPort) {}

  read(request: ClientRequest, recordId: string, input: unknown): Promise<HandoverSnapshot> {
    const query = collaborationInput(CollaborationQueryDto, input); collaborationId(recordId);
    return this.access.run(request, "view", this.selection(query.enterpriseId, recordId, "read"), async scope => this.snapshot(scope, await this.parent(scope, recordId, false)));
  }

  members(request: ClientRequest, recordId: string, input: unknown) {
    const query = collaborationInput(CollaborationQueryDto, input); collaborationId(recordId);
    return this.access.run(request, "view", this.selection(query.enterpriseId, recordId, "members"), async scope => {
      const parent = await this.parent(scope, recordId, false);
      if (!allowed(scope, parent)) throw new ForbiddenException("Task handover unavailable");
      return { recordId, enterpriseId: scope.enterpriseId, members: await handoverCandidates(scope, parent.responsibleId) };
    });
  }

  confirm(request: ClientRequest, recordId: string, input: unknown): Promise<HandoverSnapshot> {
    const body = collaborationInput(HandoverMutationDto, input); collaborationId(recordId);
    return this.access.run(request, "operate", this.selection(body.enterpriseId, recordId, "confirm"), async scope => {
      const parent = await this.parent(scope, recordId, true);
      if (!allowed(scope, parent)) throw new ForbiddenException("Task handover unavailable");
      if (parent.responsibilityRevision !== body.expectedRevision) throw new ConflictException("Task responsibility changed; reload before confirming");
      if (body.memberId === parent.responsibleId || (await handoverCandidates(scope, parent.responsibleId, body.memberId)).length !== 1) {
        throw new ForbiddenException("Handover target unavailable");
      }
      const assigned = await scope.tx.$executeRaw`INSERT INTO ai_itrade_record_assignment (project_id,enterprise_id,record_id,member_id,created_at)
        VALUES (${scope.projectId},${scope.enterpriseId},${recordId},${body.memberId},CURRENT_TIMESTAMP) ON CONFLICT (record_id,member_id) DO NOTHING`;
      if (assigned !== 0 && assigned !== 1) throw new ServiceUnavailableException("Task handover unavailable");
      const changed = await scope.tx.$executeRaw`UPDATE ai_itrade_marketing_task SET responsible_member_id=${body.memberId},
        responsibility_revision=responsibility_revision+1,responsibility_updated_by=${scope.memberId},responsibility_updated_at=CURRENT_TIMESTAMP
        WHERE record_id=${recordId} AND responsibility_revision=${body.expectedRevision}`;
      if (changed !== 1) throw new ConflictException("Task responsibility changed; reload before confirming");
      await scope.tx.auditLog.create({ data: { module: "ai-itrade-business", action: "marketing-task.handover-confirm", status: "success",
        userId: scope.memberId, workspaceId: scope.workspaceId, method: "POST", resourceType: "marketing-task-handover", resourceId: recordId,
        requestSummary: { projectId: scope.projectId, enterpriseId: scope.enterpriseId },
        beforeData: { responsibleMemberId: parent.responsibleId, revision: body.expectedRevision },
        afterData: { responsibleMemberId: body.memberId, revision: body.expectedRevision + 1 } } });
      return this.snapshot(scope, await this.parent(scope, recordId, false));
    });
  }

  private selection(enterpriseId: string, recordId: string, event: "read" | "members" | "confirm") {
    return { enterpriseId, recordId, kind: "marketing-task" as const, event: `marketing-task.handover-${event}` };
  }

  private async parent(scope: HandoverScope, recordId: string, write: boolean): Promise<HandoverParent> {
    if (scope.recordId !== recordId) throw new ForbiddenException("Task handover unavailable");
    const rows = await scope.tx.$queryRaw<HandoverParent[]>(Prisma.sql`SELECT record.id,record.title,
      record.owner_member_id AS "creatorId",creator.nickname AS "creatorName",
      COALESCE(task.responsible_member_id,record.owner_member_id) AS "responsibleId",
      COALESCE(responsible.nickname,CASE WHEN task.responsible_member_id IS NULL THEN creator.nickname END) AS "responsibleName",
      task.responsibility_revision AS "responsibilityRevision"
      FROM ai_itrade_scoped_record record JOIN ai_itrade_marketing_task task ON task.record_id=record.id
      JOIN ai_itrade_enterprise enterprise ON enterprise.id=record.enterprise_id AND enterprise.project_id=record.project_id
      JOIN member_user creator ON creator.id=record.owner_member_id LEFT JOIN member_user responsible ON responsible.id=task.responsible_member_id
      WHERE record.id=${recordId} AND record.project_id=${scope.projectId} AND record.enterprise_id=${scope.enterpriseId}
        AND enterprise.workspace_id=${scope.workspaceId} AND enterprise.status='active' AND record.status='active' AND record.kind='marketing-task'
        AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR record.owner_member_id=${scope.memberId}
          OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment assignment WHERE assignment.record_id=record.id
            AND assignment.project_id=record.project_id AND assignment.enterprise_id=record.enterprise_id AND assignment.member_id=${scope.memberId}))
      ${write ? Prisma.sql`FOR UPDATE OF record,task` : Prisma.sql`FOR SHARE OF record,task`}`);
    if (rows.length !== 1) throw new NotFoundException("Marketing task unavailable");
    return rows[0];
  }

  private async snapshot(scope: HandoverScope, parent: HandoverParent): Promise<HandoverSnapshot> {
    const rows = await scope.tx.auditLog.findMany({ where: { module: "ai-itrade-business", action: "marketing-task.handover-confirm", status: "success",
      resourceType: "marketing-task-handover", resourceId: parent.id, workspaceId: scope.workspaceId,
      AND: [{ requestSummary: { path: ["projectId"], equals: scope.projectId } }, { requestSummary: { path: ["enterpriseId"], equals: scope.enterpriseId } }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50, select: { beforeData: true, afterData: true, userId: true, createdAt: true } });
    return { recordId: parent.id, enterpriseId: scope.enterpriseId, title: parent.title, revision: parent.responsibilityRevision,
      creator: { memberId: parent.creatorId, displayName: parent.creatorName }, responsible: { memberId: parent.responsibleId, displayName: parent.responsibleName },
      canHandover: allowed(scope, parent), history: rows.map(row => {
        const before = row.beforeData as { responsibleMemberId?: unknown } | null;
        const after = row.afterData as { responsibleMemberId?: unknown; revision?: unknown } | null;
        if (typeof before?.responsibleMemberId !== "string" || typeof after?.responsibleMemberId !== "string"
          || typeof after.revision !== "number" || !row.userId) throw new ServiceUnavailableException("Handover history unavailable");
        return { fromMemberId: before.responsibleMemberId, toMemberId: after.responsibleMemberId, actorMemberId: row.userId,
          revision: after.revision, createdAt: row.createdAt.toISOString() };
      }) };
  }
}
