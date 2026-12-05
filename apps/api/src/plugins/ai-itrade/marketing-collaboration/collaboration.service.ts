import { collaborationCandidates } from "./candidates";
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import { CollaborationMutationDto, CollaborationQueryDto, collaborationId, collaborationInput } from "./collaboration.dto";
import type { CollaborationMember, CollaborationMembers, CollaborationSnapshot } from "./types";
import { MarketingTaskHandover } from "./task-handover";

type Parent = { id: string; title: string; revision: number; ownerMemberId: string };
type Assignment = { memberId: string; createdAt: Date | string };
const unavailable = () => new ServiceUnavailableException("Collaboration storage unavailable");
const iso = (value: Date | string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw unavailable();
  return date.toISOString();
};
/** The hash covers ALL original rows, including unavailable members. Names never affect CAS. */
export function collaborationRevision(rows: readonly Assignment[]): string {
  const values = rows.map(row => [row.memberId, iso(row.createdAt)]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

/** Root MUST register the four C1 events and explicit operate AND assign in the original Gate.
 * Gate owns lifecycle/member/parent locks, transaction, authorization rechecks and AuditLog.
 * Unknown events fail closed until that integration is present. No independent RBAC or audit owner.
 */
@Injectable()
export class MarketingCollaborationService {
  private readonly handovers: MarketingTaskHandover;
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort) { this.handovers = new MarketingTaskHandover(access); }

  handoverRead(request: ClientRequest, recordId: string, input: unknown) { return this.handovers.read(request, recordId, input); }
  handoverMembers(request: ClientRequest, recordId: string, input: unknown) { return this.handovers.members(request, recordId, input); }
  handoverConfirm(request: ClientRequest, recordId: string, input: unknown) { return this.handovers.confirm(request, recordId, input); }

  read(request: ClientRequest, recordId: string, input: unknown): Promise<CollaborationSnapshot> {
    const q = collaborationInput(CollaborationQueryDto, input); collaborationId(recordId);
    return this.access.run(request, "view", this.selection(q.enterpriseId, recordId, "read"), async scope => {
      const parent = await this.parent(scope, recordId, false);
      return this.snapshot(scope, parent, false);
    });
  }
  members(request: ClientRequest, recordId: string, input: unknown): Promise<CollaborationMembers> {
    const q = collaborationInput(CollaborationQueryDto, input); collaborationId(recordId);
    return this.access.run(request, "view", this.selection(q.enterpriseId, recordId, "members"), async scope => {
      const parent = await this.parent(scope, recordId, false);
      return { recordId, enterpriseId: scope.enterpriseId, members: await this.candidates(scope, parent) };
    });
  }
  assign(request: ClientRequest, recordId: string, memberId: string, input: unknown) {
    return this.mutate(request, recordId, memberId, input, true);
  }
  revoke(request: ClientRequest, recordId: string, memberId: string, input: unknown) {
    return this.mutate(request, recordId, memberId, input, false);
  }
  private selection(enterpriseId: string, recordId: string, event: "read" | "members" | "assign" | "revoke") {
    return { enterpriseId, recordId, kind: "marketing-task" as const, event: "marketing-task.collaboration-" + event };
  }
  private mutate(request: ClientRequest, recordId: string, memberId: string, input: unknown, assign: boolean): Promise<CollaborationSnapshot> {
    const b = collaborationInput(CollaborationMutationDto, input); collaborationId(recordId); collaborationId(memberId);
    return this.access.run(request, "operate", this.selection(b.enterpriseId, recordId, assign ? "assign" : "revoke"), async scope => {
      // Gate already holds its original workspace advisory lock and parent FOR UPDATE.
      // Never acquire another enterprise/workspace, upgrade a read lock or open a transaction here.
      const parent = await this.parent(scope, recordId, true);
      if (assign && (memberId === scope.memberId || memberId === parent.ownerMemberId)) throw new ForbiddenException("Collaboration target unavailable");
      if (assign && (await this.candidates(scope, parent, memberId)).length !== 1) throw new ForbiddenException("Collaboration target unavailable");
      const rows = await this.assignments(scope, recordId);
      const present = rows.some(row => row.memberId === memberId);
      // Natural set idempotency wins even with an old revision, but never bypasses admission/target checks.
      if (present === assign) return this.snapshot(scope, parent, false, rows);
      if (collaborationRevision(rows) !== b.expectedRevision) throw new ConflictException("Collaboration revision conflict");
      const changed = assign ? await scope.tx.$executeRaw`
        INSERT INTO public.ai_itrade_record_assignment (project_id, enterprise_id, record_id, member_id, created_at)
        VALUES (${scope.projectId}, ${scope.enterpriseId}, ${recordId}, ${memberId}, CURRENT_TIMESTAMP)
        ON CONFLICT (record_id, member_id) DO NOTHING`
        : await scope.tx.$executeRaw`DELETE FROM public.ai_itrade_record_assignment
          WHERE project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND record_id=${recordId} AND member_id=${memberId}`;
      if (changed !== 1) throw unavailable();
      return this.snapshot(scope, parent, true);
    });
  }
  private async parent(scope: BusinessScope, recordId: string, write: boolean): Promise<Parent> {
    if (scope.recordId !== recordId || scope.role === "user") throw new ForbiddenException("Collaboration access denied");
    const rows = await scope.tx.$queryRaw<Parent[]>(Prisma.sql`
      SELECT r.id, r.title, r.owner_member_id AS "ownerMemberId", t.revision
      FROM public.ai_itrade_scoped_record r JOIN public.ai_itrade_marketing_task t ON t.record_id=r.id
      JOIN public.ai_itrade_enterprise e ON e.id=r.enterprise_id AND e.project_id=r.project_id
      WHERE r.id=${recordId} AND r.project_id=${scope.projectId} AND r.enterprise_id=${scope.enterpriseId}
        AND e.workspace_id=${scope.workspaceId} AND e.status='active' AND r.kind='marketing-task' AND r.status='active'
        AND (${scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id=${scope.memberId}
          OR EXISTS (SELECT 1 FROM public.ai_itrade_record_assignment a WHERE a.record_id=r.id
            AND a.project_id=r.project_id AND a.enterprise_id=r.enterprise_id AND a.member_id=${scope.memberId}))
      ${write ? Prisma.sql`FOR UPDATE OF r` : Prisma.sql`FOR SHARE OF r`}`);
    if (rows.length !== 1) throw new NotFoundException("Marketing task unavailable");
    return rows[0];
  }
  private candidates(scope: BusinessScope, parent: Parent, memberId?: string): Promise<CollaborationMember[]> {
    return collaborationCandidates(scope, parent, memberId);
  }
  private assignments(scope: BusinessScope, recordId: string): Promise<Assignment[]> {
    return scope.tx.$queryRaw<Assignment[]>`SELECT member_id AS "memberId", created_at AS "createdAt"
      FROM public.ai_itrade_record_assignment WHERE project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId}
        AND record_id=${recordId} ORDER BY member_id, created_at FOR SHARE`;
  }
  private async snapshot(scope: BusinessScope, parent: Parent, changed: boolean, rows?: Assignment[]): Promise<CollaborationSnapshot> {
    const assignments = rows ?? await this.assignments(scope, parent.id);
    const names = new Map((await this.candidates(scope, parent)).map(row => [row.memberId, row.displayName]));
    return { recordId: parent.id, enterpriseId: scope.enterpriseId, revision: collaborationRevision(assignments),
      task: { title: parent.title, revision: parent.revision }, changed,
      assignees: assignments.map(row => ({ memberId: row.memberId, createdAt: iso(row.createdAt),
        displayName: names.get(row.memberId) ?? null, available: names.has(row.memberId) })) };
  }
}
