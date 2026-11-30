import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import type { CollaborationMember } from "./types";

// Extracted unchanged from 2ed4d8a marketing-collaboration; one original member/grant projection.
export function collaborationCandidates(scope: BusinessScope, parent: { ownerMemberId: string }, memberId?: string): Promise<CollaborationMember[]> {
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
