import { Prisma } from "@prisma/client";
import type { AdminBusinessScope } from "./access.port";
import type { LedgerKind } from "./contracts";
import type { CampaignQuery, LeadQuery, PageQuery } from "./dto";

/** Original enterprise/Workspace and active marketing parent; original Admin gate grants the enterprise read. */
const enterpriseJoin = Prisma.sql`JOIN ai_itrade_enterprise e ON e.project_id=r.project_id AND e.id=r.enterprise_id`;
const scopeWhere = (s: AdminBusinessScope) => Prisma.sql`r.project_id=${s.projectId} AND r.enterprise_id=${s.enterpriseId}
  AND e.workspace_id=${s.workspaceId} AND e.status='active' AND r.kind='marketing-task' AND r.status='active'`;

export function campaignRows(s: AdminBusinessScope, q: Pick<CampaignQuery, "status"> = {}, detail = false) {
  return Prisma.sql`SELECT c.id,c.enterprise_id AS "enterpriseId",c.source_record_id AS "marketingTaskId",
    t.revision AS "taskCurrentRevision",c.source_task_revision AS "sourceTaskRevision",c.generation_id AS "generationId",
    c.result_revision AS "resultRevision",c.revision,c.status,v.template->>'heading' AS heading,c.synthetic,
    c.created_at AS "createdAt",c.updated_at AS "updatedAt",a.review,p.publication
    ${detail ? Prisma.sql`,jsonb_build_object('heading',v.template->>'heading','body',v.template->>'body','ctaText',v.template->>'ctaText') AS template,
      rv.text AS "sourceResultText"` : Prisma.empty}
    FROM ai_itrade_campaign c JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id
      AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id
    ${enterpriseJoin} JOIN ai_itrade_marketing_task t ON t.record_id=r.id
    JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=c.revision
    JOIN ai_itrade_marketing_task_version tv ON tv.record_id=r.id AND tv.revision=c.source_task_revision
    JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id AND g.record_id=r.id AND g.project_id=c.project_id
      AND g.enterprise_id=c.enterprise_id AND g.workspace_id=e.workspace_id AND g.source_revision=c.source_task_revision
    JOIN ai_itrade_marketing_result_version rv ON rv.generation_id=g.id AND rv.revision=c.result_revision
      AND rv.ai_run_id=g.ai_run_id AND rv.prompt_version=g.prompt_version AND rv.text=c.source_text
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('id',a.id,'campaignRevision',a.campaign_revision,'decision',COALESCE(d.decision,'pending'),
        'submittedAt',a.submitted_at,'decidedAt',d.decided_at,'reviewerMemberId',d.reviewer_member_id) AS review
      FROM ai_itrade_campaign_review a LEFT JOIN ai_itrade_campaign_review_decision d
        ON d.review_id=a.id AND d.project_id=a.project_id AND d.enterprise_id=a.enterprise_id
      WHERE a.campaign_id=c.id AND a.project_id=c.project_id AND a.enterprise_id=c.enterprise_id
        AND a.source_record_id=c.source_record_id AND a.generation_id=c.generation_id
        AND a.source_task_revision=c.source_task_revision AND a.result_revision=c.result_revision
      ORDER BY a.submitted_at DESC,a.id DESC LIMIT 1
    ) a ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_build_object('id',p.id,'campaignRevision',p.campaign_revision,'reviewId',p.review_id,
        'historicalState',p.status,'publishedAt',p.published_at,'withdrawnAt',p.withdrawn_at) AS publication
      FROM ai_itrade_campaign_publication p WHERE p.campaign_id=c.id AND p.project_id=c.project_id
        AND p.enterprise_id=c.enterprise_id AND p.workspace_id=e.workspace_id AND p.source_record_id=c.source_record_id
        AND p.generation_id=c.generation_id AND p.source_task_revision=c.source_task_revision AND p.result_revision=c.result_revision
      ORDER BY p.published_at DESC,p.id DESC LIMIT 1
    ) p ON true
    WHERE ${scopeWhere(s)} AND c.project_id=${s.projectId} AND c.enterprise_id=${s.enterpriseId}
      AND c.status='draft' AND (${q.status ?? null}::text IS NULL OR c.status=${q.status ?? null})`;
}

export function leadRows(s: AdminBusinessScope, q: Pick<LeadQuery, "status" | "campaignId"> = {}) {
  return Prisma.sql`SELECT l.id,l.enterprise_id AS "enterpriseId",l.campaign_id AS "campaignId",l.publication_id AS "publicationId",
    l.source_record_id AS "marketingTaskId",l.synthetic,l.status,l.revision,l.created_at AS "createdAt",l.updated_at AS "updatedAt",
    (length(l.contact_name)>0) AS "hasName",(length(l.email)>0) AS "hasEmail",(length(l.phone)>0) AS "hasPhone",
    ch.actor_member_id AS "followupActorMemberId",ch.created_at AS "followupChangedAt"
    FROM ai_itrade_lead l LEFT JOIN ai_itrade_campaign_publication p ON p.id=l.publication_id AND p.project_id=l.project_id
      AND p.enterprise_id=l.enterprise_id AND p.workspace_id=l.workspace_id AND p.campaign_id=l.campaign_id AND p.source_record_id=l.source_record_id
    JOIN ai_itrade_campaign c ON c.id=l.campaign_id AND c.project_id=l.project_id AND c.enterprise_id=l.enterprise_id AND c.source_record_id=l.source_record_id
    JOIN ai_itrade_scoped_record r ON r.id=l.source_record_id AND r.project_id=l.project_id AND r.enterprise_id=l.enterprise_id
    ${enterpriseJoin}
    LEFT JOIN LATERAL (SELECT ch.actor_member_id,ch.created_at FROM ai_itrade_lead_change ch
      WHERE ch.project_id=l.project_id AND ch.enterprise_id=l.enterprise_id AND ch.lead_id=l.id AND ch.revision=l.revision
      ORDER BY ch.revision DESC,ch.id DESC LIMIT 1) ch ON true
    WHERE ${scopeWhere(s)} AND l.project_id=${s.projectId} AND l.enterprise_id=${s.enterpriseId} AND l.workspace_id=${s.workspaceId}
      AND ((l.source='manual' AND l.publication_id IS NULL) OR (l.source='landing-form' AND p.id IS NOT NULL))
      AND (${q.status ?? null}::text IS NULL OR l.status=${q.status ?? null})
      AND (${q.campaignId ?? null}::text IS NULL OR l.campaign_id=${q.campaignId ?? null})`;
}

/** Count and page share the same filtered CTE and statement snapshot, including out-of-range empty pages. */
export const paged = (rows: Prisma.Sql, q: PageQuery) => Prisma.sql`WITH scoped AS (${rows})
  SELECT (SELECT count(*)::int FROM scoped) AS total,
    (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC,p.id DESC),'[]'::jsonb)
      FROM (SELECT * FROM scoped ORDER BY "createdAt" DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) p) AS items`;

/** Existence only, no parent locks before original publication owner's member→parent ordering. */
export function existence(s: AdminBusinessScope, kind: LedgerKind, id: string) {
  return kind === "campaign" ? Prisma.sql`SELECT c.source_record_id AS "marketingTaskId" FROM ai_itrade_campaign c
    JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id
    ${enterpriseJoin} WHERE ${scopeWhere(s)} AND c.project_id=${s.projectId} AND c.enterprise_id=${s.enterpriseId} AND c.id=${id}`
    : Prisma.sql`SELECT l.source_record_id AS "marketingTaskId" FROM ai_itrade_lead l
    JOIN ai_itrade_scoped_record r ON r.id=l.source_record_id AND r.project_id=l.project_id AND r.enterprise_id=l.enterprise_id
    ${enterpriseJoin} WHERE ${scopeWhere(s)} AND l.project_id=${s.projectId} AND l.enterprise_id=${s.enterpriseId}
      AND l.workspace_id=${s.workspaceId} AND l.id=${id}`;
}

/** Exact owner associations only: never infer child audit identity from a shared parent's CID alone. */
export function auditRows(s: AdminBusinessScope, kind: LedgerKind, id: string, marketingTaskId: string) {
  const association = kind === "campaign" ? Prisma.sql`(
    (a.module='ai-itrade-admin' AND a.resource_type='marketing-campaign' AND a.resource_id=${id}) OR
    (a.module='ai-itrade-business' AND a.resource_type='marketing-task' AND a.resource_id=${marketingTaskId}
      AND a.request_summary->>'campaignId'=${id} AND a.action IN ('marketing-task.campaign-read','marketing-task.campaign-update',
        'marketing-task.campaign-versions','marketing-task.campaign-review-submit','marketing-task.campaign-review-decide',
        'marketing-task.campaign-review-list','marketing-task.campaign-review-read','marketing-task.campaign-publication-publish',
        'marketing-task.campaign-publication-list','marketing-task.campaign-publication-read','marketing-task.campaign-publication-withdraw'))
    )` : Prisma.sql`(
    (a.module IN ('ai-itrade-admin','ai-itrade-business') AND a.resource_type='marketing-task-lead' AND a.resource_id=${id}) OR
    (a.module='ai-itrade-business' AND a.resource_type='marketing-task' AND a.resource_id=${marketingTaskId}
      AND a.request_summary->>'leadId'=${id} AND a.action IN ('marketing-task.lead-read','marketing-task.lead-update'))
    )`;
  return Prisma.sql`SELECT a.id,CASE WHEN a.request_summary->>'correlationId' ~ '^[A-Za-z0-9_-]{1,128}$'
      THEN a.request_summary->>'correlationId' ELSE NULL END AS "correlationId",a.action,a.status,a.user_id AS "actorId",
    a.created_at AT TIME ZONE 'UTC' AS "createdAt" FROM audit_log a
    WHERE a.workspace_id=${s.workspaceId} AND a.request_summary->>'projectId'=${s.projectId}
      AND a.request_summary->>'enterpriseId'=${s.enterpriseId} AND ${association}`;
}
