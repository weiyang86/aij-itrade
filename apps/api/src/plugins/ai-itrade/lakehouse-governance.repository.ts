import { Prisma } from "@prisma/client";
import type { BusinessScope } from "./business-access/types";
import type { GovernanceAudit, GovernanceRepository } from "./lakehouse-governance/store";
import type { GovernanceRunRecord, GovernanceState } from "./lakehouse-governance/types";

const scope = (c: BusinessScope) => Prisma.sql`project_id=${c.projectId} AND enterprise_id=${c.enterpriseId}
  AND workspace_id=${c.workspaceId} AND member_id=${c.memberId}`;
type StoredRun = { data: Omit<GovernanceRunRecord, "requestKey" | "inputDigest">; requestKey: string; inputDigest: string; createdAt: Date };
const run = (r: StoredRun): GovernanceRunRecord => ({ ...r.data, requestKey: r.requestKey, inputDigest: r.inputDigest, createdAt: new Date(r.createdAt).toISOString() });
/** Derived synthetic exercise only; the original BusinessAccess owns this transaction. */
export class SqlLakehouseGovernanceRepository implements GovernanceRepository {
  async lock(c: BusinessScope) {
    await c.tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["ai-itrade:lakehouse-governance", c.projectId, c.enterpriseId, c.workspaceId, c.memberId])},0))`;
  }
  async read(c: BusinessScope): Promise<GovernanceState | null> {
    const rows = await c.tx.$queryRaw<{ data: GovernanceState }[]>(Prisma.sql`SELECT data FROM public.ai_itrade_lakehouse_governance_state WHERE ${scope(c)}`);
    return rows[0]?.data ?? null;
  }
  async write(c: BusinessScope, state: GovernanceState) {
    const affected = await c.tx.$executeRaw(Prisma.sql`INSERT INTO public.ai_itrade_lakehouse_governance_state
      (project_id,enterprise_id,workspace_id,member_id,revision,data) VALUES
      (${c.projectId},${c.enterpriseId},${c.workspaceId},${c.memberId},${state.revision},${JSON.stringify(state)}::jsonb)
      ON CONFLICT (project_id,enterprise_id,workspace_id,member_id) DO UPDATE SET revision=EXCLUDED.revision,data=EXCLUDED.data
      WHERE ai_itrade_lakehouse_governance_state.revision=EXCLUDED.revision-1`);
    if (affected !== 1) throw new Error("Governance scope revision unavailable");
  }
  async findRun(c: BusinessScope, key: string) {
    const rows = await c.tx.$queryRaw<StoredRun[]>(Prisma.sql`SELECT before_after_json AS data,request_key AS "requestKey",
      input_digest AS "inputDigest",created_at AS "createdAt" FROM public.ai_itrade_lakehouse_governance_run
      WHERE ${scope(c)} AND request_key=${key}`);
    return rows[0] ? run(rows[0]) : null;
  }
  async appendRun(c: BusinessScope, r: GovernanceRunRecord) {
    const { requestKey, inputDigest, ...wire } = r;
    await c.tx.$executeRaw(Prisma.sql`INSERT INTO public.ai_itrade_lakehouse_governance_run
      (id,project_id,enterprise_id,workspace_id,member_id,request_key,input_digest,revision,before_after_json,actor_member_id,created_at)
      VALUES (${r.id}::uuid,${c.projectId},${c.enterpriseId},${c.workspaceId},${c.memberId},${requestKey},${inputDigest},${r.revisionAfter},${JSON.stringify(wire)}::jsonb,${c.memberId},${r.createdAt}::timestamptz)`);
  }
  async history(c: BusinessScope, page: number, pageSize: number) {
    // All callers hold the same scope lock through Gate commit; count and page cannot diverge.
    const totals = await c.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_itrade_lakehouse_governance_run WHERE ${scope(c)}`);
    const rows = await c.tx.$queryRaw<StoredRun[]>(Prisma.sql`SELECT before_after_json AS data,request_key AS "requestKey",
      input_digest AS "inputDigest",created_at AS "createdAt" FROM public.ai_itrade_lakehouse_governance_run
      WHERE ${scope(c)} ORDER BY revision DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
    return { items: rows.map(run), total: totals[0]?.total ?? 0, page, pageSize };
  }
  async audit(c: BusinessScope, e: GovernanceAudit) {
    await c.tx.auditLog.create({ data: { module: "ai-itrade", action: "lakehouse_governance_" + e.event,
      userId: c.memberId, workspaceId: c.workspaceId, method: e.event === "export" ? "GET" : "POST", status: "success",
      path: "/api/client/plugins/ai-itrade/lakehouse-governance", resourceType: "ai_itrade_lakehouse_governance", resourceId: e.runId,
      requestSummary: { projectId: c.projectId, enterpriseId: c.enterpriseId, mode: "synthetic-governance/v1", scope: "own" },
      afterData: { revision: e.revision, ...(e.runId ? { runId: e.runId } : {}), ...(e.ruleId ? { ruleId: e.ruleId } : {}), ...(e.total === undefined ? {} : { total: e.total }) } } });
  }
}
