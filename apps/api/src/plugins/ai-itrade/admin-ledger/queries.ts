import { Prisma } from "@prisma/client";
import type { AdminBusinessScope, LedgerKind } from "./access.port";

export const recordKind = (kind: LedgerKind) => kind === "marketing" ? "marketing-task" : "trade-document";
// ITradeScopedRecord has no workspace_id/deleted_at. Its authoritative enterprise carries Workspace.
export function visible(scope: AdminBusinessScope, kind: LedgerKind) {
  return Prisma.sql`r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
    AND e.project_id = r.project_id AND e.id = r.enterprise_id AND e.workspace_id = ${scope.workspaceId}
    AND e.status = 'active' AND r.status = 'active' AND r.kind = ${recordKind(kind)}`;
}
export const enterpriseJoin = Prisma.sql`JOIN ai_itrade_enterprise e ON e.id = r.enterprise_id AND e.project_id = r.project_id`;
export const headProjection = Prisma.sql`r.id, r.title, r.enterprise_id AS "enterpriseId", e.name AS "enterpriseName",
  r.owner_member_id AS "ownerMemberId", r.synthetic, d.revision, r.created_at AS "createdAt", d.updated_at AS "updatedAt"`;
export function detailJoin(kind: LedgerKind) {
  return kind === "marketing" ? Prisma.sql`JOIN ai_itrade_marketing_task d ON d.record_id = r.id`
    : Prisma.sql`JOIN ai_itrade_trade_document d ON d.record_id = r.id`;
}
const marketingBody = Prisma.sql`jsonb_build_object('product', v.draft->'product', 'markets', v.draft->'markets',
  'countries', v.draft->'countries', 'languages', v.draft->'languages', 'goal', v.draft->'goal')`;
const tradeBody = Prisma.sql`jsonb_build_object('documentType', v.draft->'documentType', 'text', v.draft->'text',
  'fields', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', f->'id', 'label', f->'label',
    'value', f->'value', 'provenance', f->'provenance')), '[]'::jsonb) FROM jsonb_array_elements(v.draft->'fields') f))`;

// References come from the saved report, then bind to their original owners. Never select snapshot/file content.
const recognitionMetadata = Prisma.sql`LEFT JOIN LATERAL (
  SELECT jsonb_build_object('id', g.id, 'sourceRevision', g.source_revision, 'reviewedRevision', g.reviewed_revision,
    'runId', g.ai_run_id, 'traceId', g.trace_id, 'promptVersion', g.prompt_version) AS metadata
  FROM ai_itrade_trade_recognition g
  JOIN ai_itrade_trade_document_version sv ON sv.record_id = g.record_id AND sv.revision = g.source_revision
  JOIN ai_itrade_trade_document_version rv ON rv.record_id = g.record_id AND rv.revision = g.reviewed_revision
    AND rv.actor_member_id = g.reviewer_member_id
  JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id AND ar.workspace_id = g.workspace_id
    AND ar.member_id = g.requester_member_id AND ar.agent_code = 'itrade-trade-recognition-v1' AND ar.status = 'succeeded'
  JOIN ai_execution_trace t ON t.id = g.trace_id AND t.job_id = ar.job_id AND t.project_id = g.project_id
    AND t.capability_code = 'text.generate' AND t.status = 'succeeded'
  WHERE g.id = p.snapshot #>> '{recognition,id}' AND g.record_id = r.id
    AND g.project_id = r.project_id AND g.enterprise_id = r.enterprise_id AND g.workspace_id = e.workspace_id
    AND g.review IS NOT NULL AND g.parse_error_code IS NULL AND g.reviewed_revision = g.source_revision + 1
    AND g.reviewed_revision <= p.source_revision AND g.prompt_version = 'itrade-trade-recognition/v1'
    AND p.snapshot #>> '{recognition,runId}' = g.ai_run_id AND p.snapshot #>> '{recognition,traceId}' = g.trace_id
    AND p.snapshot #>> '{recognition,promptVersion}' = g.prompt_version
    AND p.snapshot #> '{recognition,sourceRevision}' = to_jsonb(g.source_revision)
    AND p.snapshot #> '{recognition,reviewedRevision}' = to_jsonb(g.reviewed_revision)
) rec ON true`;
function reportJoins() {
  return Prisma.sql`FROM ai_itrade_trade_document_report p JOIN ai_itrade_trade_document_version v
    ON v.record_id = p.record_id AND v.revision = p.source_revision
    JOIN ai_itrade_scoped_record r ON r.id = p.record_id ${enterpriseJoin} ${detailJoin("trade")}`;
}
const savedReportBinding = Prisma.sql`p.snapshot->>'format' = p.format AND p.snapshot->'formatVersion' = to_jsonb(p.format_version)
  AND p.snapshot #>> '{enterprise,id}' = r.enterprise_id AND p.snapshot #>> '{source,recordId}' = r.id
  AND p.snapshot #> '{source,sourceRevision}' = to_jsonb(v.revision)`;
function tradeReports(scope: AdminBusinessScope, id: string) {
  const where = Prisma.sql`${visible(scope, "trade")} AND r.id = ${id} AND p.format = 'json'`;
  return Prisma.sql`SELECT 'report:' || p.id, 'report', NULL::int, p.source_revision, NULL::text, p.created_by, p.created_at,
      jsonb_build_object('reportId', p.id, 'format', p.format, 'formatVersion', p.format_version)
    ${reportJoins()} WHERE ${where} AND p.format_version = 1
    UNION ALL
    SELECT 'report:' || p.id, 'report', NULL::int, p.source_revision, NULL::text, p.created_by, p.created_at,
      jsonb_build_object('reportId', p.id, 'format', p.format, 'formatVersion', p.format_version, 'recognition', rec.metadata)
    ${reportJoins()} ${recognitionMetadata}
    WHERE ${where} AND p.format_version = 2 AND ${savedReportBinding} AND rec.metadata IS NOT NULL
      AND p.analysis_id IS NULL AND p.analysis_revision IS NULL
    UNION ALL
    SELECT 'report:' || p.id, 'report', NULL::int, p.source_revision, NULL::text, p.created_by, p.created_at,
      jsonb_build_object('reportId', p.id, 'format', p.format, 'formatVersion', p.format_version,
        'recognition', rec.metadata, 'analysis', jsonb_build_object('id', g.id, 'revision', av.revision,
          'sourceRevision', g.source_revision, 'runId', g.ai_run_id, 'traceId', g.trace_id,
          'promptVersion', g.prompt_version, 'confirmedBy', av.confirmed_by))
    ${reportJoins()}
    JOIN ai_itrade_trade_analysis g ON g.id = p.analysis_id AND g.record_id = r.id AND g.project_id = r.project_id
      AND g.enterprise_id = r.enterprise_id AND g.workspace_id = e.workspace_id AND g.source_revision = v.revision
    JOIN ai_itrade_trade_analysis_review av ON av.analysis_id = g.id AND av.revision = p.analysis_revision
      AND av.revision <= g.review_revision
    JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id AND ar.workspace_id = g.workspace_id
      AND ar.member_id = g.requester_member_id AND ar.agent_code = 'itrade-trade-analysis-v1' AND ar.status = 'succeeded'
    JOIN ai_execution_trace t ON t.id = g.trace_id AND t.job_id = ar.job_id AND t.project_id = g.project_id
      AND t.capability_code = 'text.generate' AND t.status = 'succeeded'
    ${recognitionMetadata}
    WHERE ${where} AND p.format_version = 3 AND ${savedReportBinding} AND g.parse_error_code IS NULL
      AND g.prompt_version = 'itrade-trade-analysis/v1' AND p.snapshot #>> '{analysis,id}' = g.id
      AND p.snapshot #> '{analysis,sourceRevision}' = to_jsonb(g.source_revision)
      AND p.snapshot #> '{analysis,review,revision}' = to_jsonb(av.revision)
      AND p.snapshot #>> '{analysis,review,confirmedBy}' = av.confirmed_by
      AND p.snapshot #>> '{analysis,runId}' = g.ai_run_id AND p.snapshot #>> '{analysis,traceId}' = g.trace_id
      AND p.snapshot #>> '{analysis,promptVersion}' = g.prompt_version
      AND (NOT (p.snapshot ? 'recognition') OR rec.metadata IS NOT NULL)`;
}

/** Each UNION arm independently rebinds record/project/enterprise/Workspace and saved source. */
export function history(scope: AdminBusinessScope, kind: LedgerKind, id: string) {
  const source = kind === "marketing" ? Prisma.sql`ai_itrade_marketing_task_version` : Prisma.sql`ai_itrade_trade_document_version`;
  const base = Prisma.sql`SELECT 'source:' || v.revision AS id, 'source-version' AS type, v.revision,
    v.revision AS "sourceRevision", NULL::text AS "generationId", v.actor_member_id AS "actorMemberId", v.created_at AS "createdAt",
    ${kind === "marketing" ? marketingBody : tradeBody} AS body
    FROM ${source} v JOIN ai_itrade_scoped_record r ON r.id = v.record_id ${enterpriseJoin} ${detailJoin(kind)}
    WHERE ${visible(scope, kind)} AND r.id = ${id}`;
  if (kind === "trade") return Prisma.sql`${base} UNION ALL ${tradeReports(scope, id)}`;
  const generationScope = Prisma.sql`${visible(scope, kind)} AND r.id = ${id} AND g.record_id = r.id
    AND g.project_id = r.project_id AND g.enterprise_id = r.enterprise_id AND g.workspace_id = e.workspace_id`;
  return Prisma.sql`${base} UNION ALL
    SELECT 'generation:' || g.id, 'generation', NULL::int, g.source_revision, g.id, g.requester_member_id, g.created_at,
      jsonb_build_object('language', g.language, 'status', g.status, 'resultRevision', g.result_revision,
        'runId', g.ai_run_id, 'promptVersion', g.prompt_version, 'outcomeUncertain', COALESCE(ar.status = 'unknown', false))
    FROM ai_itrade_marketing_generation g JOIN ai_itrade_marketing_task_version v
      ON v.record_id = g.record_id AND v.revision = g.source_revision
    JOIN ai_itrade_scoped_record r ON r.id = g.record_id ${enterpriseJoin} ${detailJoin(kind)}
    LEFT JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id
      AND ar.workspace_id = g.workspace_id AND ar.member_id = g.requester_member_id WHERE ${generationScope}
    UNION ALL
    SELECT 'result:' || g.id || ':' || z.revision, 'result-version', z.revision, g.source_revision, g.id,
      z.actor_member_id, z.created_at, CASE WHEN EXISTS (SELECT 1 FROM ai_itrade_marketing_generation_plan_binding protected_plan
        WHERE protected_plan.generation_id=g.id) THEN
          jsonb_build_object('origin',z.origin,'runId',z.ai_run_id,'promptVersion',z.prompt_version,'language',g.language,'contentRestricted',true)
        ELSE jsonb_build_object('text', z.text, 'origin', z.origin, 'runId', z.ai_run_id,
          'promptVersion', z.prompt_version, 'language', g.language) END
    FROM ai_itrade_marketing_result_version z JOIN ai_itrade_marketing_generation g ON g.id = z.generation_id
      AND g.ai_run_id = z.ai_run_id AND g.prompt_version = z.prompt_version
    JOIN ai_itrade_marketing_task_version v ON v.record_id = g.record_id AND v.revision = g.source_revision
    JOIN ai_itrade_scoped_record r ON r.id = g.record_id ${enterpriseJoin} ${detailJoin(kind)} WHERE ${generationScope}`;
}
