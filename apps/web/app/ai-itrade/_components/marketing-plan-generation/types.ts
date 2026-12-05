import type { MarketingGeneration, MarketingGenerationApi, MarketingGenerationDetail, MarketingGenerationPage, MarketingResultExport } from "../marketing-workbench/marketing-generation-api";
import type { MarketingGenerationPanelProps } from "../marketing-workbench/marketing-generation-panel";
import type { PlanSource, PlanSummary, PlanVersion } from "../marketing-plan/types";
import type { MarketingOutputRepresentation } from "../marketing-output/render";

export type PlanGenerationBinding = Readonly<{
  generationId: string; recordId: string; enterpriseId: string; sourceRevision: number;
  planId: string; planRevision: number; taskDigest: string; planVersionDigest: string;
  sources: readonly PlanSource[]; requestDigest: string; boundAt: string; inputMode: "saved-plan-goal-json/v1";
}>;
export type PlanGenerationDetail = MarketingGenerationDetail & Readonly<{ planBinding: PlanGenerationBinding }>;
export type PlanGenerationPage = Omit<MarketingGenerationPage, "items"> & Readonly<{ items: readonly (MarketingGeneration & { planBinding: PlanGenerationBinding })[] }>;
export type PlanGenerationExport = MarketingResultExport & Readonly<{ planBinding: PlanGenerationBinding }>;
export type SavedPlanSelection = Readonly<{ plan: PlanSummary; version: PlanVersion }>;
export type PlanGenerationSubmit = Readonly<{
  enterpriseId: string; planId: string; planRevision: number; expectedSourceRevision: number; language: string; requestKey: string;
}>;
export interface MarketingPlanGenerationApi extends Omit<MarketingGenerationApi, "submit" | "list" | "detail" | "refresh" | "save" | "exportVersion"> {
  list(enterpriseId: string, recordId: string, page: number, signal?: AbortSignal): Promise<PlanGenerationPage>;
  detail(enterpriseId: string, recordId: string, id: string, signal?: AbortSignal): Promise<PlanGenerationDetail>;
  submitFromPlan(recordId: string, body: PlanGenerationSubmit, signal?: AbortSignal): Promise<PlanGenerationDetail>;
  refresh(enterpriseId: string, recordId: string, id: string, signal?: AbortSignal): Promise<PlanGenerationDetail>;
  save(recordId: string, id: string, body: { enterpriseId: string; expectedResultRevision: number; text: string }, signal?: AbortSignal): Promise<PlanGenerationDetail>;
  exportVersion(enterpriseId: string, recordId: string, id: string, revision: number, signal?: AbortSignal): Promise<PlanGenerationExport>;
  deliverExport?(value: PlanGenerationExport): void;
  deliverOutputExport?(value: PlanGenerationExport, representation: MarketingOutputRepresentation): void;
}
export type MarketingPlanGenerationPanelProps = Omit<MarketingGenerationPanelProps, "api" | "onExport"> & Readonly<{
  api: MarketingPlanGenerationApi; selection: SavedPlanSelection | null; planDirty: boolean; planBusy?: boolean;
  /** Navigation only; no save, model call or publication. */
  onReturnToPlan?: () => void;
  /** Root gates task/plan navigation with its existing unsaved-input confirmation. */
  onInteractionChange?: (state: Readonly<{ dirty: boolean; pending: boolean }>) => void;
  onResultChange?: (ready: boolean | undefined) => void;
}>;
