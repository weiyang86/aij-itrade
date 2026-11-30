import { NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DirectoryScope, EnterpriseScope } from "./access.port";
import { count, iso, unavailable, type EnterpriseItem, type MemberItem, type Page, type PageQuery } from "./dto";

type EnterpriseRow = Omit<EnterpriseItem, "canExport" | "status" | "createdAt" | "updatedAt"> & { createdAt: Date | string; updatedAt: Date | string };
type MemberRow = Omit<MemberItem, "synthetic" | "accountCode" | "membershipStatus" | "joinedAt" | "accountCreatedAt" | "lastLoginAt"> & {
  joinedAt: Date | string; accountCreatedAt: Date | string; lastLoginAt: Date | string | null };
type Snapshot<T> = { items: T[]; total: number };

// A disabled account can still have a current active association. Removed/suspended/deleted
// associations and deleted accounts are excluded; the account status is never a member filter.
export const currentMembers = Prisma.sql`m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL
  AND m.deleted_at IS NULL AND u.deleted_at IS NULL`;
const workspaceVisible = Prisma.sql`w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL AND w.personal_owner_member_id IS NULL`;
const enterpriseProjection = Prisma.sql`e.id, e.project_id AS "projectId", e.workspace_id AS "workspaceId", e.code, e.name,
  w.name AS "workspaceName", e.synthetic, e.created_at AT TIME ZONE 'UTC' AS "createdAt", e.updated_at AT TIME ZONE 'UTC' AS "updatedAt",
  (SELECT count(*)::int FROM public.client_workspace_membership m JOIN public.member_user u ON u.id=m.member_id
    WHERE m.workspace_id=e.workspace_id AND ${currentMembers}) AS "currentMemberCount"`;
function enterprise(row: EnterpriseRow): EnterpriseItem {
  return { id: row.id, projectId: row.projectId, workspaceId: row.workspaceId, code: row.code, name: row.name,
    workspaceName: row.workspaceName, synthetic: row.synthetic, status: "active", currentMemberCount: count(row.currentMemberCount),
    canExport: false, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
}
function page<T, R>(rows: Snapshot<T>[], query: PageQuery, serialize: (row: T) => R): Page<R> {
  if (rows.length !== 1 || !Array.isArray(rows[0].items)) throw unavailable();
  const total = count(rows[0].total);
  if (rows[0].items.length > query.pageSize || rows[0].items.length > total) throw unavailable();
  return { items: rows[0].items.map(serialize), total, ...query };
}

/** Read only; grant predicates never live here. Each total and page uses one SQL statement snapshot. */
export class EnterpriseLedgerRepository {
  async directory(scope: DirectoryScope, query: PageQuery): Promise<Page<EnterpriseItem>> {
    const authorized = scope.workspaceIds.length ? Prisma.sql`e.workspace_id IN (${Prisma.join([...scope.workspaceIds])})` : Prisma.sql`FALSE`;
    const rows = await scope.tx.$queryRaw<Snapshot<EnterpriseRow>[]>(Prisma.sql`WITH scoped AS (
      SELECT ${enterpriseProjection} FROM public.ai_itrade_enterprise e JOIN public.client_workspace w ON w.id=e.workspace_id
      WHERE e.project_id=${scope.projectId} AND e.status='active' AND ${workspaceVisible} AND ${authorized} FOR SHARE OF e,w)
      SELECT (SELECT count(*)::int FROM scoped) AS total,
        (SELECT COALESCE(jsonb_agg(p ORDER BY p.name,p.id),'[]'::jsonb)
          FROM (SELECT * FROM scoped ORDER BY name,id LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize}) p) AS items`);
    return page(rows, query, enterprise);
  }
  async enterprise(scope: EnterpriseScope): Promise<EnterpriseItem> {
    const rows = await scope.tx.$queryRaw<EnterpriseRow[]>(Prisma.sql`SELECT ${enterpriseProjection}
      FROM public.ai_itrade_enterprise e JOIN public.client_workspace w ON w.id=e.workspace_id
      WHERE e.project_id=${scope.projectId} AND e.id=${scope.enterpriseId} AND e.workspace_id=${scope.workspaceId}
        AND e.status='active' AND ${workspaceVisible} FOR SHARE OF e,w`);
    if (rows.length !== 1) throw new NotFoundException("Enterprise unavailable");
    return enterprise(rows[0]);
  }
  async members(scope: EnterpriseScope, query: PageQuery): Promise<Page<MemberItem>> {
    const rows = await scope.tx.$queryRaw<Snapshot<MemberRow>[]>(Prisma.sql`WITH scoped AS (
      SELECT u.id AS "memberId", u.nickname AS "displayName", u.status AS "accountStatus",
        m.joined_at AT TIME ZONE 'UTC' AS "joinedAt", u.created_at AT TIME ZONE 'UTC' AS "accountCreatedAt",
        u.last_login_at AT TIME ZONE 'UTC' AS "lastLoginAt"
      FROM public.client_workspace_membership m JOIN public.member_user u ON u.id=m.member_id
      JOIN public.client_workspace w ON w.id=m.workspace_id JOIN public.ai_itrade_enterprise e ON e.workspace_id=w.id
      WHERE e.project_id=${scope.projectId} AND e.id=${scope.enterpriseId} AND e.workspace_id=${scope.workspaceId}
        AND e.status='active' AND ${workspaceVisible} AND ${currentMembers} FOR SHARE OF m,u)
      SELECT (SELECT count(*)::int FROM scoped) AS total,
        (SELECT COALESCE(jsonb_agg(p ORDER BY p."joinedAt",p."memberId"),'[]'::jsonb)
          FROM (SELECT * FROM scoped ORDER BY "joinedAt","memberId" LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize}) p) AS items`);
    // Use the original string member ID as a safe account number; username may contain email/mobile.
    return page(rows, query, row => ({ memberId: row.memberId, displayName: row.displayName, accountCode: row.memberId,
      accountStatus: row.accountStatus, membershipStatus: "active", synthetic: null,
      joinedAt: iso(row.joinedAt), accountCreatedAt: iso(row.accountCreatedAt), lastLoginAt: row.lastLoginAt === null ? null : iso(row.lastLoginAt) }));
  }
}
