import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import { parseDraft } from "../trade-documents/dto";
import { projectSuggestion } from "../trade-reports/recognition-source";
import { TRADE_RECOGNITION_PROMPT_VERSION } from "../trade-recognition/model.port";
import { cohortPredicate, type CohortRecord } from "./cohort";
import type { OverviewWindow } from "./types";

export type RecognitionRow = { id: string; recordId: string; kind: "trade"; title: string;
  createdAt: Date | string; suggestion: unknown; sourceDraft: unknown };
export function recognitionRows(s: BusinessScope, cohort: readonly CohortRecord[], w: OverviewWindow) {
  return Prisma.sql`
    SELECT g.id, r.id AS "recordId", 'trade'::text AS kind, r.title, g.created_at AS "createdAt",
      g.suggestion, sv.draft AS "sourceDraft"
    FROM public.ai_itrade_trade_recognition g
    JOIN public.ai_itrade_scoped_record r ON r.id = g.record_id AND r.project_id = g.project_id AND r.enterprise_id = g.enterprise_id
    JOIN public.ai_itrade_trade_document d ON d.record_id = r.id
    JOIN public.ai_itrade_trade_document_version sv ON sv.record_id = g.record_id AND sv.revision = g.source_revision
    JOIN public.ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id
      AND ar.workspace_id = g.workspace_id AND ar.member_id = g.requester_member_id AND ar.agent_code = 'itrade-trade-recognition-v1'
    WHERE ${cohortPredicate(cohort)} AND r.project_id = ${s.projectId} AND r.enterprise_id = ${s.enterpriseId}
      AND r.kind = 'trade-document' AND r.status = 'active' AND r.synthetic = ${s.synthetic}
      AND g.workspace_id = ${s.workspaceId} AND ar.status = 'succeeded' AND g.prompt_version = ${TRADE_RECOGNITION_PROMPT_VERSION}
      AND g.parse_error_code IS NULL AND g.suggestion IS NOT NULL
      AND g.created_at >= ${new Date(w.from)} AND g.created_at < ${new Date(w.to)}
    ORDER BY g.created_at DESC, g.id DESC`;
}
/** Count and pagination happen AFTER strict validation, never after an unvalidated SQL DISTINCT/LIMIT.
 * Reuse the existing report owner's saved-suggestion validator (including UTF-16 quote offsets).
 * A later invalid recognition does not hide an earlier valid one in this same interval.
 */
export function validRecognitions(rows: readonly RecognitionRow[]): RecognitionRow[] {
  const documents = new Map<string, RecognitionRow>();
  const sorted = [...rows].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id.localeCompare(a.id));
  for (const row of sorted) {
    if (documents.has(row.recordId)) continue;
    try {
      const source = parseDraft(row.sourceDraft);
      const suggestion = projectSuggestion(row.suggestion, source.text);
      if (suggestion.documentType === source.documentType) documents.set(row.recordId, row);
    } catch { /* Invalid saved suggestions contribute neither a count nor a detail item. */ }
  }
  return [...documents.values()];
}
