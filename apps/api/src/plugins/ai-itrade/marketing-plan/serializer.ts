import { MARKETING_PLAN_PROMPT_VERSION, type MarketingPlanSummary, type MarketingPlanVersion, type StoredPlan, type StoredPlanVersion } from "./types";

/** Production projection, also imported by frontend contract tests. Never spreads a stored request. */
export function serializeMarketingPlan(row: StoredPlan, actorMemberId: string, taskRevision: number, grants: { canOperate: boolean; canExport: boolean; canExecute: boolean },
  compatibility?: MarketingPlanSummary["taskCompatibility"]): MarketingPlanSummary {
  const own = row.requesterMemberId === actorMemberId, current = row.sourceRevision === taskRevision;
  const compatible = compatibility ? compatibility.currentRevision === taskRevision && compatibility.contentUnchanged : current;
  return { planId: row.id, recordId: row.recordId, enterpriseId: row.enterpriseId, sourceRevision: row.sourceRevision,
    taskDigest: row.taskDigest, sourceIsCurrent: current, sources: structuredClone(row.sources), status: row.status,
    ...(compatibility ? { taskCompatibility: { currentRevision: compatibility.currentRevision, contentUnchanged: compatibility.contentUnchanged } } : {}),
    resultRevision: row.resultRevision, requestedByCurrentMember: own, runId: row.runId, traceId: row.traceId,
    promptVersion: MARKETING_PLAN_PROMPT_VERSION, failure: row.failure, outcomeUncertain: row.outcomeUncertain,
    capabilities: { canRefresh: grants.canOperate && grants.canExecute && own && compatible && (row.status === "queued" || row.status === "running" || row.outcomeUncertain),
      canEdit: grants.canOperate && own && compatible && row.status === "succeeded" && row.resultRevision < 1000,
      canExport: grants.canExport && row.resultRevision > 0 },
    createdAt: new Date(row.createdAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString() };
}
export function serializeMarketingPlanVersion(row: StoredPlanVersion): MarketingPlanVersion {
  return { revision: row.revision, content: structuredClone(row.content), origin: row.origin, actorMemberId: row.actorMemberId,
    runId: row.runId, traceId: row.traceId, promptVersion: MARKETING_PLAN_PROMPT_VERSION, createdAt: new Date(row.createdAt).toISOString() };
}
