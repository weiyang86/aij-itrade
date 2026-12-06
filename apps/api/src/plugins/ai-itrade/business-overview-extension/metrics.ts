import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import { cohortPredicate, type CohortRecord } from "../business-overview/cohort";
import { DEFINITIONS, TABLES } from "../business-overview/metrics";
import type { OverviewWindow } from "../business-overview/types";
import { EXTENSION_METRIC_IDS, METRIC_IDS_V2, type ExtensionItem, type ExtensionMetricId, type MetricIdV2 } from "./types";
import { LEAD_STATUSES } from "../leads/leads.dto";

const parents = ["ai_itrade_scoped_record", "ai_itrade_record_assignment", "ai_itrade_marketing_task", "ai_itrade_campaign", "ai_itrade_campaign_publication"];
export const EXTENSION_DEFINITIONS = {
  "publication-records": { label: "发布记录数（含已撤回）", definition: "当前可见 active 营销任务下按首次发布时间落在 [from,to) 的发布记录数，包含 published 与 withdrawn；不代表当前有效链接。",
    timeField: "ai_itrade_campaign_publication.published_at", dedupKey: "publicationId", tables: parents },
  "lead-records": { label: "线索记录数", definition: "当前可见 active 营销任务下按线索创建时间落在 [from,to) 的原始线索记录数，包含手工与落地页来源、全部跟进状态及已撤回发布的线索；沿用原提交去重，不代表唯一客户数或成交数。",
    timeField: "ai_itrade_lead.created_at", dedupKey: "leadId", tables: [...parents, "ai_itrade_lead"] },
} as const;
export const DEFINITIONS_V2 = { ...DEFINITIONS, ...EXTENSION_DEFINITIONS };
export const TABLES_V2 = [...new Set([...TABLES, ...Object.values(EXTENSION_DEFINITIONS).flatMap(d => d.tables)])];
export function metricIdV2(value: unknown): MetricIdV2 {
  if (typeof value !== "string" || !METRIC_IDS_V2.includes(value as MetricIdV2)) throw new BadRequestException({ code: "BUSINESS_OVERVIEW_INPUT_INVALID" });
  return value as MetricIdV2;
}
export function isExtensionMetric(id: MetricIdV2): id is ExtensionMetricId {
  return (EXTENSION_METRIC_IDS as readonly string[]).includes(id);
}

/** Record history, not live public-link eligibility. Both totals and pages consume this exact relation.
 * Current visibility is locked by the original cohort owner on EVERY request, including pinned asOf.
 * Never join contacts, follow-up notes, public slugs or current approval/publisher eligibility here.
 */
export function extensionRows(s: BusinessScope, cohort: readonly CohortRecord[], id: ExtensionMetricId, w: OverviewWindow): Prisma.Sql {
  const binding = Prisma.sql`${cohortPredicate(cohort)} AND r.project_id = ${s.projectId} AND r.enterprise_id = ${s.enterpriseId}
    AND r.kind = 'marketing-task' AND r.status = 'active' AND r.synthetic = ${s.synthetic}
    AND p.workspace_id = ${s.workspaceId} AND p.synthetic = r.synthetic AND c.synthetic = r.synthetic
    AND p.status IN ('published', 'withdrawn')`;
  const parent = Prisma.sql`FROM public.ai_itrade_campaign_publication p
    JOIN public.ai_itrade_scoped_record r ON r.id = p.source_record_id AND r.project_id = p.project_id AND r.enterprise_id = p.enterprise_id
    JOIN public.ai_itrade_marketing_task t ON t.record_id = r.id
    JOIN public.ai_itrade_campaign c ON c.id = p.campaign_id AND c.project_id = p.project_id AND c.enterprise_id = p.enterprise_id
      AND c.source_record_id = p.source_record_id`;
  if (id === "publication-records") return Prisma.sql`
    SELECT DISTINCT p.id, r.id AS "recordId", 'publication'::text AS kind, p.template->>'heading' AS title,
      p.published_at AS "createdAt", p.campaign_id AS "campaignId", p.id AS "publicationId", p.status
    ${parent} WHERE ${binding} AND p.published_at >= ${new Date(w.from)} AND p.published_at < ${new Date(w.to)}`;
  return Prisma.sql`
    SELECT DISTINCT l.id, r.id AS "recordId", 'lead'::text AS kind, r.title,
      l.created_at AS "createdAt", l.campaign_id AS "campaignId", l.publication_id AS "publicationId", l.status
    FROM public.ai_itrade_lead l
    JOIN public.ai_itrade_scoped_record r ON r.id = l.source_record_id AND r.project_id = l.project_id AND r.enterprise_id = l.enterprise_id
    JOIN public.ai_itrade_marketing_task t ON t.record_id = r.id
    JOIN public.ai_itrade_campaign c ON c.id = l.campaign_id AND c.project_id = l.project_id AND c.enterprise_id = l.enterprise_id
      AND c.source_record_id = l.source_record_id AND c.synthetic = l.synthetic
    LEFT JOIN public.ai_itrade_campaign_publication p ON p.id = l.publication_id AND p.project_id = l.project_id AND p.enterprise_id = l.enterprise_id
      AND p.workspace_id = l.workspace_id AND p.campaign_id = l.campaign_id AND p.source_record_id = l.source_record_id AND p.synthetic = l.synthetic
    WHERE ${cohortPredicate(cohort)} AND r.project_id = ${s.projectId} AND r.enterprise_id = ${s.enterpriseId}
      AND r.kind = 'marketing-task' AND r.status = 'active' AND r.synthetic = ${s.synthetic}
      AND l.workspace_id = ${s.workspaceId} AND l.synthetic = r.synthetic
      AND ((l.source = 'manual' AND l.publication_id IS NULL) OR (l.source = 'landing-form' AND p.id IS NOT NULL AND p.status IN ('published', 'withdrawn')))
      AND l.created_at >= ${new Date(w.from)} AND l.created_at < ${new Date(w.to)}`;
}

type StoredExtensionItem = Omit<ExtensionItem, "href" | "createdAt"> & { createdAt: Date | string };
export async function readExtensionMetric(s: BusinessScope, cohort: readonly CohortRecord[], id: ExtensionMetricId, w: OverviewWindow,
  pagination?: { page: number; pageSize: number }): Promise<{ total: number; items: ExtensionItem[] }> {
  if (!cohort.length) return { total: 0, items: [] };
  const [result] = await s.tx.$queryRaw<{ total: number; items: StoredExtensionItem[] }[]>(Prisma.sql`
    WITH visible AS (${extensionRows(s, cohort, id, w)})
    SELECT (SELECT count(*)::int FROM visible) AS total,
      (SELECT COALESCE(jsonb_agg(p ORDER BY p."createdAt" DESC, p.id DESC), '[]'::jsonb)
        FROM (SELECT * FROM visible ORDER BY "createdAt" DESC, id DESC
          LIMIT ${pagination?.pageSize ?? 0} OFFSET ${pagination ? (pagination.page - 1) * pagination.pageSize : 0}) p) AS items`);
  if (!result || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.items)) {
    throw new ServiceUnavailableException({ code: "BUSINESS_OVERVIEW_UNAVAILABLE" });
  }
  if (result.items.some(row => row.kind !== (id === "publication-records" ? "publication" : "lead")
    || typeof row.campaignId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(row.campaignId)
    || !(typeof row.publicationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(row.publicationId)
      || (id === "lead-records" && row.publicationId === null))
    || !(id === "publication-records" ? ["published", "withdrawn"] : [...LEAD_STATUSES]).includes(row.status))) {
    throw new ServiceUnavailableException({ code: "BUSINESS_OVERVIEW_UNAVAILABLE" });
  }
  return { total: result.total, items: result.items.map(row => ({
    id: row.id, recordId: row.recordId, kind: row.kind, title: row.title, createdAt: new Date(row.createdAt).toISOString(),
    campaignId: row.campaignId, publicationId: row.publicationId, status: row.status,
    href: `/ai-itrade/campaigns?${row.kind === "publication" ? "publicationId" : "leadId"}=${encodeURIComponent(row.id)}&recordId=${encodeURIComponent(row.recordId)}`,
  } as ExtensionItem)) };
}
