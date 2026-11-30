import { collaborationCandidates } from "../marketing-collaboration/candidates";
/** T1 business adaptation from marketing-collaboration/collaboration.service.ts @ 2ed4d8a8214a0cd7225258945bd554607d30498f.
 * Original member/grant/assignment owners remain authoritative. Root will extract the unchanged candidates SQL after STOP. */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { collaborationRevision } from "../marketing-collaboration/collaboration.service";
export { collaborationRevision } from "../marketing-collaboration/collaboration.service";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessAction, BusinessSelection, BusinessScope } from "../business-access/types";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import { CollaborationMutationDto, CollaborationQueryDto, collaborationId, collaborationInput } from "./collaboration.dto";
import type { CollaborationMember, CollaborationMembers, CollaborationSnapshot } from "./types";

type Parent = { id: string; title: string; revision: number; ownerMemberId: string };
type Assignment = { memberId: string; createdAt: Date | string };
const unavailable = () => new ServiceUnavailableException("Collaboration storage unavailable");
const iso = (value: Date | string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw unavailable();
  return date.toISOString();
};
/** Root MUST register the four T1 events and explicit operate AND assign in the original Gate.
 * Gate owns lifecycle/member/parent locks, transaction, authorization rechecks and AuditLog.
 * Unknown events fail closed until that integration is present. No independent RBAC or audit owner.
 */
@Injectable()
export class TradeCollaborationService {
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort) {}

  read(request: ClientRequest, recordId: string, input: unknown): Promise<CollaborationSnapshot> {
    const q = collaborationInput(CollaborationQueryDto, input); collaborationId(recordId);
    return this.run(request, "view", this.selection(q.enterpriseId, recordId, "read"), async scope => {
      const parent = await this.parent(scope, recordId, false);
      return this.snapshot(scope, parent, false);
    });
  }
  members(request: ClientRequest, recordId: string, input: unknown): Promise<CollaborationMembers> {
    const q = collaborationInput(CollaborationQueryDto, input); collaborationId(recordId);
    return this.run(request, "view", this.selection(q.enterpriseId, recordId, "members"), async scope => {
      if (scope.role === "user") throw new ForbiddenException("Collaboration access denied");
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
    return { enterpriseId, recordId, kind: "trade-document" as const, event: "trade-document.collaboration-" + event };
  }
  private async run<T>(request: ClientRequest, action: BusinessAction, selection: BusinessSelection,
    operation: (scope: BusinessScope) => Promise<T>): Promise<T> {
    try { return await this.access.run(request, action, selection, operation); }
    catch (error) {
      // These fixed server events require root registration; absence is an integration outage.
      // Input validation happens before this call. Never emulate admission or report success.
      if (error instanceof BadRequestException && error.message === "Invalid business event") throw unavailable();
      throw error;
    }
  }
  private mutate(request: ClientRequest, recordId: string, memberId: string, input: unknown, assign: boolean): Promise<CollaborationSnapshot> {
    const b = collaborationInput(CollaborationMutationDto, input); collaborationId(recordId); collaborationId(memberId);
    return this.run(request, "operate", this.selection(b.enterpriseId, recordId, assign ? "assign" : "revoke"), async scope => {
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
    if (scope.recordId !== recordId || (write && scope.role === "user")) throw new ForbiddenException("Collaboration access denied");
    const rows = await scope.tx.$queryRaw<Parent[]>(Prisma.sql`
      SELECT r.id, r.title, r.owner_member_id AS "ownerMemberId", t.revision
      FROM public.ai_itrade_scoped_record r JOIN public.ai_itrade_trade_document t ON t.record_id=r.id
      JOIN public.ai_itrade_enterprise e ON e.id=r.enterprise_id AND e.project_id=r.project_id
      WHERE r.id=${recordId} AND r.project_id=${scope.projectId} AND r.enterprise_id=${scope.enterpriseId}
        AND e.workspace_id=${scope.workspaceId} AND e.status='active' AND r.kind='trade-document' AND r.status='active' AND r.synthetic=${scope.synthetic}
        AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id=${scope.memberId}
          OR EXISTS (SELECT 1 FROM public.ai_itrade_record_assignment a WHERE a.record_id=r.id
            AND a.project_id=r.project_id AND a.enterprise_id=r.enterprise_id AND a.member_id=${scope.memberId}))
      ${write ? Prisma.sql`FOR UPDATE OF r` : Prisma.sql`FOR SHARE OF r`}`);
    if (rows.length !== 1) throw new NotFoundException("Trade document unavailable");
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
      document: { title: parent.title, revision: parent.revision }, changed,
      assignees: assignments.map(row => ({ memberId: row.memberId, createdAt: iso(row.createdAt),
        displayName: names.get(row.memberId) ?? null, available: names.has(row.memberId) })) };
  }
}
