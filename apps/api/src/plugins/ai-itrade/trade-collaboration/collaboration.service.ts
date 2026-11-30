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
    // This is a projection of the ORIGINAL membership/role/grant owner, not a new grant decision.
    // Same-home is frozen by C1 clarification; cross-home admins are deliberately outside this card.
    return scope.tx.$queryRaw<CollaborationMember[]>(Prisma.sql`
      SELECT u.id AS "memberId", u.nickname AS "displayName"
      FROM public.ai_itrade_member_home h JOIN public.member_user u ON u.id=h.member_id
      JOIN public.client_workspace_membership m ON m.member_id=u.id AND m.workspace_id=${scope.workspaceId}
      JOIN public.client_workspace w ON w.id=m.workspace_id
      JOIN public.client_workspace_role r ON r.id=m.role_id AND r.workspace_id=m.workspace_id
      JOIN public.client_workspace_role_permission g ON g.role_id=r.id
      JOIN public.client_workspace_permission p ON p.id=g.permission_id
      WHERE h.project_id=${scope.projectId} AND h.home_enterprise_id=${scope.enterpriseId}
        AND u.id<>${scope.memberId} AND u.id<>${parent.ownerMemberId}
        AND u.status='active' AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
        AND m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL AND m.deleted_at IS NULL
        AND w.status='active' AND w.deleted_at IS NULL AND r.status='active' AND r.deleted_at IS NULL
        AND r.code IN ('ai-itrade-admin','ai-itrade-operator','ai-itrade-user')
        AND g.deleted_at IS NULL AND p.code='workspace.context.read' AND p.status='active' AND p.deleted_at IS NULL
        ${memberId === undefined ? Prisma.empty : Prisma.sql`AND u.id=${memberId}`}
      ORDER BY u.id FOR SHARE OF h,u,w,m,r,g,p`);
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
