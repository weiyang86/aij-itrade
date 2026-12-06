import type { MarketingTaskDraftDto } from "../marketing-tasks/marketing-tasks.dto";

export const MARKETING_PLAN_PROMPT_VERSION = "itrade-marketing-plan/v1" as const;
export const MARKETING_PLAN_AGENT_CODE = "itrade-marketing-plan-v1" as const;
export type SourceSelector = Readonly<{
  kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId?: string;
}>;
export type SourcePage = Readonly<{ page: number; start: number; end: number }>;
export type ResolvedPlanSource = SourceSelector & Readonly<{
  title: string; content: string; contentSha256: string; authorMemberId: string;
  fileId?: string | null; fileChecksum?: string | null; parserVersion?: string | null; pages: readonly SourcePage[];
}>;
/** sourceId is the original documentId; a request cannot select that document twice. */
export type PlanSourceBinding = Readonly<{
  sourceId: string; kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId: string | null;
  title: string; contentSha256: string; authorMemberId: string; fileId: string | null;
  fileChecksum: string | null; parserVersion: string | null; pages: readonly SourcePage[];
}>;
export type PlanObservation = Readonly<{ text: string; sourceId: string; sourceRevision: number; quote: string; start: number; end: number }>;
export type PlanContent = Readonly<{
  observations: readonly PlanObservation[]; toVerify: readonly string[]; audienceHypotheses: readonly string[];
  contentThemes: readonly string[]; nextSteps: readonly string[];
}>;
export type PlanFailure = "MODEL_FAILED" | "MODEL_REFUSED" | "MODEL_OUTPUT_INVALID" | null;
export type PlanStatus = "queued" | "running" | "succeeded" | "failed";
export type MarketingPlanSummary = {
  planId: string; recordId: string; enterpriseId: string; sourceRevision: number; taskDigest: string; sourceIsCurrent: boolean;
  taskCompatibility?: { currentRevision: number; contentUnchanged: boolean };
  sources: PlanSourceBinding[]; status: PlanStatus; resultRevision: number; requestedByCurrentMember: boolean;
  runId: string | null; traceId: string | null; promptVersion: typeof MARKETING_PLAN_PROMPT_VERSION;
  failure: PlanFailure; outcomeUncertain: boolean; capabilities: { canRefresh: boolean; canEdit: boolean; canExport: boolean };
  createdAt: string; updatedAt: string;
};
export type MarketingPlanVersion = {
  revision: number; content: PlanContent; origin: "generated" | "edited"; actorMemberId: string;
  runId: string; traceId: string | null; promptVersion: typeof MARKETING_PLAN_PROMPT_VERSION; createdAt: string;
};
export type MarketingPlanDetail = { plan: MarketingPlanSummary; versions: MarketingPlanVersion[] };
export type MarketingPlanPage = { items: MarketingPlanSummary[]; total: number; page: number; pageSize: number };
export type MarketingPlanSourceCandidate = PlanSourceBinding;
export type MarketingPlanSourcePage = { items: MarketingPlanSourceCandidate[]; total: number; page: number; pageSize: number };
export type StoredTask = { revision: number; draft: MarketingTaskDraftDto };
export type StoredPlan = {
  id: string; projectId: string; enterpriseId: string; workspaceId: string; recordId: string; sourceRevision: number;
  taskDigest: string; sources: PlanSourceBinding[]; requesterMemberId: string; requestIdentity: string;
  bindingDigest: string; idempotencyKey: string; promptVersion: typeof MARKETING_PLAN_PROMPT_VERSION;
  status: PlanStatus; resultRevision: number; runId: string | null; traceId: string | null;
  failure: PlanFailure; outcomeUncertain: boolean; createdAt: Date | string; updatedAt: Date | string;
};
export type StoredPlanVersion = Omit<MarketingPlanVersion, "createdAt"> & { createdAt: Date | string };
