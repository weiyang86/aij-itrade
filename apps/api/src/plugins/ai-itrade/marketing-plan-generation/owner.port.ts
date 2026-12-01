import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { MarketingGenerationDetail, MarketingGenerationSummary, MarketingResultVersion } from "../marketing-generation/marketing-generation.dto";
import type { MarketingTaskDraftDto } from "../marketing-tasks/marketing-tasks.dto";
import type { PlanSourceBinding } from "../marketing-plan/types";

export const ITRADE_PLAN_GENERATION_OWNER = Symbol("ITRADE_PLAN_GENERATION_OWNER");

/** Immutable provenance only. Original generation/version/Run/cost remain the sole result owners. */
export type PlanGenerationBinding = Readonly<{
  generationId: string; recordId: string; enterpriseId: string; sourceRevision: number;
  planId: string; planRevision: number; taskDigest: string; planVersionDigest: string;
  sources: readonly PlanSourceBinding[]; requestDigest: string; boundAt: string;
  inputMode: "saved-plan-goal-json/v1";
}>;
export type PlanGenerationDetail = MarketingGenerationDetail & { planBinding: PlanGenerationBinding };
export type PlanGenerationSummary = MarketingGenerationSummary & { planBinding: PlanGenerationBinding };
export type PlanGenerationPage = { items: PlanGenerationSummary[]; total: number; page: number; pageSize: number };
export type PlanGenerationExport = {
  format: "ai-itrade-marketing-result/v1"; exportedAt: string; generation: MarketingGenerationSummary;
  source: { revision: number; draft: MarketingTaskDraftDto }; version: MarketingResultVersion;
  planBinding: PlanGenerationBinding;
};
export type SubmitPlanGeneration = Readonly<{
  enterpriseId: string; planId: string; planRevision: number; expectedSourceRevision: number; language: string; requestKey: string;
}>;
export type PlanGenerationQuery = Readonly<{ enterpriseId: string }>;
export type PlanGenerationListQuery = PlanGenerationQuery & Readonly<{ page: number; pageSize: number }>;
export type SavePlanGeneration = PlanGenerationQuery & Readonly<{ expectedResultRevision: number; text: string }>;

/** Root implements inside the ORIGINAL generation owner. No adapter-side auth transaction or model call.
 * Every operation, including generic original routes, must reauthorize all immutable bound sources.
 * submit atomically binds the same-task saved plan version before original runtime I/O; settlement
 * repeats identity/source authorization. Reuse original request-key/unknown/CID/SideEffectFence rules.
 */
export interface MarketingPlanGenerationOwnerPort {
  submitFromPlan(request: ClientRequest, recordId: string, body: SubmitPlanGeneration): Promise<PlanGenerationDetail>;
  listFromPlan(request: ClientRequest, recordId: string, query: PlanGenerationListQuery): Promise<PlanGenerationPage>;
  detailFromPlan(request: ClientRequest, recordId: string, id: string, query: PlanGenerationQuery): Promise<PlanGenerationDetail>;
  refreshFromPlan(request: ClientRequest, recordId: string, id: string, body: PlanGenerationQuery): Promise<PlanGenerationDetail>;
  saveFromPlan(request: ClientRequest, recordId: string, id: string, body: SavePlanGeneration): Promise<PlanGenerationDetail>;
  exportFromPlan(request: ClientRequest, recordId: string, id: string, revision: string, query: PlanGenerationQuery): Promise<PlanGenerationExport>;
}
