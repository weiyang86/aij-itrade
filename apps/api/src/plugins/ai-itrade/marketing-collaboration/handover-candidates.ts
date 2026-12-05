import { Prisma } from "@prisma/client";
import type { HandoverMember, HandoverScope } from "./handover.types";

export function handoverCandidates(scope: HandoverScope, currentMemberId: string, memberId?: string): Promise<HandoverMember[]> {
  return scope.tx.$queryRaw<HandoverMember[]>(Prisma.sql`SELECT member.id AS "memberId",member.nickname AS "displayName"
    FROM ai_itrade_member_home home JOIN member_user member ON member.id=home.member_id
    JOIN client_workspace_membership membership ON membership.member_id=member.id AND membership.workspace_id=${scope.workspaceId}
    JOIN client_workspace workspace ON workspace.id=membership.workspace_id
    JOIN client_workspace_role role ON role.id=membership.role_id AND role.workspace_id=membership.workspace_id
    JOIN client_workspace_role_permission context_grant ON context_grant.role_id=role.id AND context_grant.deleted_at IS NULL
    JOIN client_workspace_permission context_permission ON context_permission.id=context_grant.permission_id
      AND context_permission.code='workspace.context.read' AND context_permission.status='active' AND context_permission.deleted_at IS NULL
    JOIN client_workspace_role_permission operate_grant ON operate_grant.role_id=role.id AND operate_grant.deleted_at IS NULL
    JOIN client_workspace_permission operate_permission ON operate_permission.id=operate_grant.permission_id
      AND operate_permission.code='plugin.ai-itrade.enterprise.operate' AND operate_permission.status='active' AND operate_permission.deleted_at IS NULL
    WHERE home.project_id=${scope.projectId} AND home.home_enterprise_id=${scope.enterpriseId} AND member.id<>${currentMemberId}
      AND member.status='active' AND member.deleted_at IS NULL AND member.email_verified_at IS NOT NULL
      AND membership.status='active' AND membership.disabled_at IS NULL AND membership.removed_at IS NULL AND membership.deleted_at IS NULL
      AND workspace.status='active' AND workspace.deleted_at IS NULL AND role.status='active' AND role.deleted_at IS NULL
      AND role.code IN ('ai-itrade-admin','ai-itrade-operator','ai-itrade-user')
      ${memberId === undefined ? Prisma.empty : Prisma.sql`AND member.id=${memberId}`}
    ORDER BY member.nickname,member.id
    FOR SHARE OF home,member,membership,workspace,role,context_grant,context_permission,operate_grant,operate_permission`);
}
