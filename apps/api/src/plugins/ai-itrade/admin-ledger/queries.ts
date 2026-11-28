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

/** Each UNION arm independently rebinds record/project/enterprise/Workspace and saved source. */
export function history(scope: AdminBusinessScope, kind: LedgerKind, id: string) {
  const source = kind === "marketing" ? Prisma.sql`ai_itrade_marketing_task_version` : Prisma.sql`ai_itrade_trade_document_version`;
  const base = Prisma.sql`SELECT 'source:' || v.revision AS id, 'source-version' AS type, v.revision,
    v.revision AS "sourceRevision", NULL::text AS "generationId", v.actor_member_id AS "actorMemberId", v.created_at AS "createdAt",
    ${kind === "marketing" ? marketingBody : tradeBody} AS body
    FROM ${source} v JOIN ai_itrade_scoped_record r ON r.id = v.record_id ${enterpriseJoin} ${detailJoin(kind)}
    WHERE ${visible(scope, kind)} AND r.id = ${id}`;
  if (kind === "trade") return Prisma.sql`${base} UNION ALL
    SELECT 'report:' || p.id, 'report', NULL::int, p.source_revision, NULL::text, p.created_by, p.created_at,
      jsonb_build_object('reportId', p.id, 'format', p.format, 'formatVersion', p.format_version)
    FROM ai_itrade_trade_document_report p JOIN ai_itrade_trade_document_version v
      ON v.record_id = p.record_id AND v.revision = p.source_revision
    JOIN ai_itrade_scoped_record r ON r.id = p.record_id ${enterpriseJoin} ${detailJoin(kind)}
    WHERE ${visible(scope, kind)} AND r.id = ${id} AND p.format = 'json' AND p.format_version = 1`;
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
      z.actor_member_id, z.created_at, jsonb_build_object('text', z.text, 'origin', z.origin, 'runId', z.ai_run_id,
        'promptVersion', z.prompt_version, 'language', g.language)
    FROM ai_itrade_marketing_result_version z JOIN ai_itrade_marketing_generation g ON g.id = z.generation_id
      AND g.ai_run_id = z.ai_run_id AND g.prompt_version = z.prompt_version
    JOIN ai_itrade_marketing_task_version v ON v.record_id = g.record_id AND v.revision = g.source_revision
    JOIN ai_itrade_scoped_record r ON r.id = g.record_id ${enterpriseJoin} ${detailJoin(kind)} WHERE ${generationScope}`;
}
