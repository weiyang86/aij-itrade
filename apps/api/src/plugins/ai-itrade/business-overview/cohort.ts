import { ForbiddenException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";

export type CohortRecord = { id: string; kind: "marketing-task" | "trade-document"; ownerMemberId: string };
export const enterpriseWide = (s: BusinessScope) => s.role !== "user" && s.recordVisibility === "enterprise";
export function cohortPredicate(cohort: readonly CohortRecord[]) {
  return cohort.length ? Prisma.sql`r.id IN (${Prisma.join(cohort.map(row => row.id))})` : Prisma.sql`FALSE`;
}
/** Original lock order: gate identity/grants -> parent rows in ID order -> this member's assignments.
 * A concurrent revoke that wins before the assignment lock invalidates the entire response.
 * A revoke that follows waits for the original gate's commit; asOf never freezes authorization.
 */
export async function lockCohort(s: BusinessScope): Promise<CohortRecord[]> {
  const rows = await s.tx.$queryRaw<CohortRecord[]>`
    SELECT r.id, r.kind, r.owner_member_id AS "ownerMemberId" FROM public.ai_itrade_scoped_record r
    WHERE r.project_id = ${s.projectId} AND r.enterprise_id = ${s.enterpriseId}
      AND r.status = 'active' AND r.synthetic = ${s.synthetic} AND r.kind IN ('marketing-task', 'trade-document')
      AND (${enterpriseWide(s)}::boolean OR r.owner_member_id = ${s.memberId} OR EXISTS (
        SELECT 1 FROM public.ai_itrade_record_assignment a WHERE a.record_id = r.id
          AND a.project_id = r.project_id AND a.enterprise_id = r.enterprise_id AND a.member_id = ${s.memberId}))
    ORDER BY r.id FOR SHARE OF r`;
  if (!enterpriseWide(s) && rows.length) {
    const assignments = await s.tx.$queryRaw<{ recordId: string }[]>(Prisma.sql`
      SELECT a.record_id AS "recordId" FROM public.ai_itrade_record_assignment a
      WHERE a.project_id = ${s.projectId} AND a.enterprise_id = ${s.enterpriseId} AND a.member_id = ${s.memberId}
        AND a.record_id IN (${Prisma.join(rows.map(row => row.id))}) ORDER BY a.record_id FOR SHARE OF a`);
    const assigned = new Set(assignments.map(row => row.recordId));
    if (rows.some(row => row.ownerMemberId !== s.memberId && !assigned.has(row.id))) {
      throw new ForbiddenException("Enterprise access denied");
    }
  }
  return rows;
}
