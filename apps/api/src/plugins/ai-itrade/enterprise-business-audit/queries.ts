import { Prisma } from "@prisma/client";
import type { BusinessAuditKind } from "./contracts";
import { auditId, auditKind, auditQuery, type BusinessAuditQuery } from "./dto";
import type { BusinessAuditTrustedScope } from "./owner.port";

// Bounded original-owner vocabulary at af3a0bb. Collection/access events without an exact
// authoritative object are deliberately ineligible; adding a writer requires an explicit mapping.
const actions = (prefix: string, values: readonly string[]) => Object.freeze(values.map(v => prefix + "." + v));
export const BUSINESS_AUDIT_ACTIONS = Object.freeze({
  "marketing-task": actions("marketing-task", ["create", "read", "update", "versions", "export",
    "generation-request", "generation-refresh", "generation-settle", "generation-list", "generation-read", "result-update", "result-export",
    "collaboration-read", "collaboration-members", "collaboration-assign", "collaboration-revoke"]),
  "trade-document": actions("trade-document", ["create", "read", "update", "versions", "download",
    "report-create", "report-list", "report-read", "report-export", "recognition-request", "recognition-refresh", "recognition-settle",
    "recognition-review", "recognition-list", "recognition-read", "analysis-request", "analysis-refresh", "analysis-settle", "analysis-review",
    "analysis-list", "analysis-read", "analysis-reviews", "analysis-review-read", "pdf-read", "pdf-source", "pdf-evidence-read", "pdf-evidence-export",
    "collaboration-read", "collaboration-members", "collaboration-assign", "collaboration-revoke"]),
  "marketing-campaign": actions("marketing-task", ["campaign-read", "campaign-update", "campaign-versions", "campaign-review-submit",
    "campaign-review-decide", "campaign-review-read", "campaign-publication-publish", "campaign-publication-read", "campaign-publication-withdraw", "lead-submit"]),
  "marketing-task-lead": actions("marketing-task", ["lead-read", "lead-update", "lead-follow-up"]),
});
export const BUSINESS_AUDIT_RESOURCE_TYPES = Object.freeze({
  "marketing-task": Object.freeze(["marketing-task"]), "trade-document": Object.freeze(["trade-document"]),
  "marketing-campaign": Object.freeze(["marketing-task", "campaign-publication"]),
  "marketing-task-lead": Object.freeze(["marketing-task", "marketing-task-lead"]),
});
const enterpriseJoin = Prisma.sql`JOIN public.ai_itrade_enterprise e ON e.project_id=r.project_id AND e.id=r.enterprise_id`;
function recordScope(s: BusinessAuditTrustedScope, kind: "marketing-task" | "trade-document") {
  return Prisma.sql`r.project_id=${s.projectId} AND r.enterprise_id=${s.enterpriseId} AND r.kind=${kind}
    AND r.status='active' AND e.project_id=${s.projectId} AND e.id=${s.enterpriseId}
    AND e.workspace_id=${s.workspaceId} AND e.status='active'`;
}
const projection = (kind: BusinessAuditKind, record: Prisma.Sql) => Prisma.sql`a.id,
  a.created_at AT TIME ZONE 'UTC' AS "createdAt",a.module,a.action,a.status,a.user_id AS "actorId",
  a.resource_type AS "resourceType",a.resource_id AS "resourceId",
  CASE WHEN a.request_summary->>'correlationId' ~ '^[A-Za-z0-9_-]{1,128}$' THEN a.request_summary->>'correlationId' ELSE NULL END AS "correlationId",
  ${kind}::text AS "sourceKind",${record} AS "sourceRecordId",e.id AS "sourceEnterpriseId"`;

function originalAssociations(s: BusinessAuditTrustedScope, kind: BusinessAuditKind) {
  if (kind === "marketing-task" || kind === "trade-document") {
    const detail = kind === "marketing-task" ? Prisma.sql`JOIN public.ai_itrade_marketing_task d ON d.record_id=r.id`
      : Prisma.sql`JOIN public.ai_itrade_trade_document d ON d.record_id=r.id`;
    return Prisma.sql`SELECT ${projection(kind, Prisma.sql`r.id`)} FROM events a
      JOIN public.ai_itrade_scoped_record r ON a.resource_id=r.id AND a.resource_type=${kind}
      ${enterpriseJoin} ${detail} WHERE ${recordScope(s, kind)}`;
  }
  if (kind === "marketing-campaign") {
    const campaignJoin = Prisma.sql`JOIN public.ai_itrade_scoped_record r ON r.id=c.source_record_id
      AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id ${enterpriseJoin}
      JOIN public.ai_itrade_marketing_task d ON d.record_id=r.id`;
    const scoped = Prisma.sql`${recordScope(s, "marketing-task")} AND c.project_id=${s.projectId} AND c.enterprise_id=${s.enterpriseId}`;
    return Prisma.sql`SELECT ${projection(kind, Prisma.sql`c.id`)} FROM events a
      JOIN public.ai_itrade_campaign c ON a.resource_type='marketing-task' AND a.resource_id=c.source_record_id
        AND a.request_summary->>'campaignId'=c.id ${campaignJoin}
      WHERE ${scoped} AND a.action <> 'marketing-task.lead-submit'
      UNION ALL
      SELECT ${projection(kind, Prisma.sql`c.id`)} FROM events a
      JOIN public.ai_itrade_campaign_publication p ON a.resource_type='campaign-publication' AND a.resource_id=p.id
      JOIN public.ai_itrade_campaign c ON c.id=p.campaign_id AND c.project_id=p.project_id
        AND c.enterprise_id=p.enterprise_id AND c.source_record_id=p.source_record_id ${campaignJoin}
      WHERE ${scoped} AND p.workspace_id=${s.workspaceId} AND a.action='marketing-task.lead-submit'`;
  }
  return Prisma.sql`SELECT ${projection(kind, Prisma.sql`l.id`)} FROM events a
    JOIN public.ai_itrade_lead l ON (
      (a.resource_type='marketing-task-lead' AND a.resource_id=l.id AND a.action='marketing-task.lead-follow-up') OR
      (a.resource_type='marketing-task' AND a.resource_id=l.source_record_id AND a.request_summary->>'leadId'=l.id
        AND a.action IN ('marketing-task.lead-read','marketing-task.lead-update')))
    JOIN public.ai_itrade_campaign c ON c.id=l.campaign_id AND c.project_id=l.project_id
      AND c.enterprise_id=l.enterprise_id AND c.source_record_id=l.source_record_id
    JOIN public.ai_itrade_campaign_publication p ON p.id=l.publication_id AND p.campaign_id=c.id AND p.project_id=l.project_id
      AND p.enterprise_id=l.enterprise_id AND p.workspace_id=l.workspace_id AND p.source_record_id=l.source_record_id
    JOIN public.ai_itrade_scoped_record r ON r.id=l.source_record_id AND r.project_id=l.project_id AND r.enterprise_id=l.enterprise_id
    ${enterpriseJoin} JOIN public.ai_itrade_marketing_task d ON d.record_id=r.id
    WHERE ${recordScope(s, "marketing-task")} AND l.project_id=${s.projectId} AND l.enterprise_id=${s.enterpriseId}
      AND l.workspace_id=${s.workspaceId}`;
}

/** Pure SQL for the ORIGINAL AuditQueryService only. All values are bound; no arbitrary where or Workspace input.
 * Metadata is mandatory for these known writers and is checked in addition to actual original object ownership.
 * Count, list and detail reuse precisely this scope. A CID never supplies or widens object association.
 */
function scopedRows(scope: BusinessAuditTrustedScope, value: BusinessAuditKind, input: BusinessAuditQuery) {
  const kind = auditKind(value), q = auditQuery(input);
  auditId(scope.projectId); auditId(scope.workspaceId); auditId(scope.enterpriseId);
  if (scope.enterpriseId !== q.enterpriseId) throw new Error("Untrusted audit scope");
  return Prisma.sql`WITH events AS (
    SELECT a.id,a.created_at,a.module,a.action,a.status,a.user_id,a.resource_type,a.resource_id,a.request_summary
    FROM public.audit_log a WHERE a.module='ai-itrade-business' AND a.workspace_id=${scope.workspaceId}
      AND a.request_summary->>'projectId'=${scope.projectId} AND a.request_summary->>'enterpriseId'=${scope.enterpriseId}
      AND a.action IN (${Prisma.join(BUSINESS_AUDIT_ACTIONS[kind])})
      AND a.resource_type IN (${Prisma.join(BUSINESS_AUDIT_RESOURCE_TYPES[kind])}) AND a.status IN ('success','failed')
      AND a.created_at AT TIME ZONE 'UTC' >= ${q.from}::timestamptz
      AND a.created_at AT TIME ZONE 'UTC' < ${q.to}::timestamptz
      AND (${q.status ?? null}::text IS NULL OR a.status=${q.status ?? null})
      AND (${q.resourceId ?? null}::text IS NULL OR a.resource_id=${q.resourceId ?? null})
      AND (${q.correlationId ?? null}::text IS NULL OR a.request_summary->>'correlationId'=${q.correlationId ?? null})
  ) ${originalAssociations(scope, kind)}`;
}
export function businessAuditListSql(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, input: BusinessAuditQuery) {
  const q = auditQuery(input);
  return Prisma.sql`WITH eligible AS (${scopedRows(scope, kind, q)})
    SELECT (SELECT count(*)::int FROM eligible) AS total,
      (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC,p.id ASC),'[]'::jsonb)
        FROM (SELECT * FROM eligible ORDER BY "createdAt" DESC,id ASC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`;
}
export function businessAuditDetailSql(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, input: BusinessAuditQuery, id: string) {
  return Prisma.sql`WITH eligible AS (${scopedRows(scope, kind, input)}) SELECT * FROM eligible WHERE id=${auditId(id)}`;
}
