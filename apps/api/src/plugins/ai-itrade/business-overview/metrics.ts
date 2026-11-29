import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import type { MetricId, OverviewMetric, OverviewWindow } from "./types";
import { cohortPredicate, type CohortRecord } from "./cohort";

type Definition = Pick<OverviewMetric, "label" | "definition" | "timeField" | "dedupKey"> & { tables: readonly string[] };
const parents = ["ai_itrade_scoped_record", "ai_itrade_record_assignment"];
export const DEFINITIONS: Record<MetricId, Definition> = {
  "marketing-tasks": { label: "营销任务", definition: "当前可见 active 营销任务，按任务创建时间落在 [from,to) 内统计。", timeField: "ai_itrade_scoped_record.created_at", dedupKey: "recordId", tables: [...parents, "ai_itrade_marketing_task"] },
  "marketing-results": { label: "已保存文案版本", definition: "可见 active 营销任务下已保存的生成或人工编辑文案版本，按版本创建时间统计。", timeField: "ai_itrade_marketing_result_version.created_at", dedupKey: "generationId+revision", tables: [...parents, "ai_itrade_marketing_task", "ai_itrade_marketing_generation", "ai_itrade_marketing_result_version"] },
  "trade-documents": { label: "贸易文档", definition: "当前可见 active 贸易文档，按文档创建时间落在 [from,to) 内统计。", timeField: "ai_itrade_scoped_record.created_at", dedupKey: "recordId", tables: [...parents, "ai_itrade_trade_document"] },
  "recognized-documents": { label: "已识别文档", definition: "识别记录创建于 [from,to)、原 Run 成功且保存建议通过严格原文校验的可见 active 文档去重数；明细选每文档最新合格识别。", timeField: "ai_itrade_trade_recognition.created_at", dedupKey: "recordId", tables: [...parents, "ai_itrade_trade_document", "ai_itrade_trade_document_version", "ai_itrade_trade_recognition", "ai_agent_run"] },
  "review-reports": { label: "已保存报告", definition: "可见 active 贸易文档下创建于 [from,to) 的报告快照数，包含实际已安装的全部报告格式版本。", timeField: "ai_itrade_trade_document_report.created_at", dedupKey: "reportId", tables: [...parents, "ai_itrade_trade_document", "ai_itrade_trade_document_report"] },
  "campaign-drafts": { label: "活动草稿", definition: "可见 active 营销任务下当前仍为 draft 且创建于 [from,to) 的活动数。", timeField: "ai_itrade_campaign.created_at", dedupKey: "campaignId", tables: [...parents, "ai_itrade_marketing_task", "ai_itrade_campaign", "ai_itrade_campaign_version"] },
};
export const TABLES = [...new Set(Object.values(DEFINITIONS).flatMap(definition => definition.tables))];

/** Reused for both the overview count and the detail page; no assignment JOIN multiplies child rows. */
export function metricRows(s: BusinessScope, cohort: readonly CohortRecord[], id: Exclude<MetricId, "recognized-documents">, w: OverviewWindow): Prisma.Sql {
  const parent = Prisma.sql`${cohortPredicate(cohort)} AND r.project_id = ${s.projectId} AND r.enterprise_id = ${s.enterpriseId}
    AND r.status = 'active' AND r.synthetic = ${s.synthetic}`;
  const window = (field: Prisma.Sql) => Prisma.sql`${field} >= ${new Date(w.from)} AND ${field} < ${new Date(w.to)}`;
  switch (id) {
    case "marketing-tasks": return Prisma.sql`
      SELECT DISTINCT r.id, r.id AS "recordId", 'marketing'::text AS kind, r.title, r.created_at AS "createdAt"
      FROM public.ai_itrade_scoped_record r JOIN public.ai_itrade_marketing_task t ON t.record_id = r.id
      WHERE ${parent} AND r.kind = 'marketing-task' AND ${window(Prisma.sql`r.created_at`)}`;
    case "trade-documents": return Prisma.sql`
      SELECT DISTINCT r.id, r.id AS "recordId", 'trade'::text AS kind, r.title, r.created_at AS "createdAt"
      FROM public.ai_itrade_scoped_record r JOIN public.ai_itrade_trade_document d ON d.record_id = r.id
      WHERE ${parent} AND r.kind = 'trade-document' AND ${window(Prisma.sql`r.created_at`)}`;
    case "marketing-results": return Prisma.sql`
      SELECT DISTINCT (g.id || ':' || v.revision::text) AS id, r.id AS "recordId", 'marketing'::text AS kind,
        r.title, v.created_at AS "createdAt"
      FROM public.ai_itrade_marketing_result_version v JOIN public.ai_itrade_marketing_generation g ON g.id = v.generation_id
        AND g.ai_run_id = v.ai_run_id AND g.prompt_version = v.prompt_version
      JOIN public.ai_itrade_scoped_record r ON r.id = g.record_id
      JOIN public.ai_itrade_marketing_task t ON t.record_id = r.id
      WHERE ${parent} AND r.kind = 'marketing-task' AND g.project_id = r.project_id AND g.enterprise_id = r.enterprise_id
        AND g.workspace_id = ${s.workspaceId} AND g.status = 'succeeded' AND g.result_revision >= v.revision
        AND ${window(Prisma.sql`v.created_at`)}`;
    case "review-reports": return Prisma.sql`
      SELECT DISTINCT p.id, r.id AS "recordId", 'trade'::text AS kind, r.title, p.created_at AS "createdAt"
      FROM public.ai_itrade_trade_document_report p JOIN public.ai_itrade_scoped_record r ON r.id = p.record_id
      JOIN public.ai_itrade_trade_document d ON d.record_id = r.id
      WHERE ${parent} AND r.kind = 'trade-document' AND ${window(Prisma.sql`p.created_at`)}`;
    case "campaign-drafts": return Prisma.sql`
      SELECT DISTINCT c.id, r.id AS "recordId", 'campaign'::text AS kind, cv.template->>'heading' AS title, c.created_at AS "createdAt"
      FROM public.ai_itrade_campaign c JOIN public.ai_itrade_scoped_record r ON r.id = c.source_record_id
      JOIN public.ai_itrade_marketing_task t ON t.record_id = r.id
      JOIN public.ai_itrade_campaign_version cv ON cv.campaign_id = c.id AND cv.revision = c.revision
      WHERE ${parent} AND r.kind = 'marketing-task' AND c.project_id = r.project_id AND c.enterprise_id = r.enterprise_id
        AND c.synthetic = ${s.synthetic} AND c.status = 'draft' AND ${window(Prisma.sql`c.created_at`)}`;
  }
}
