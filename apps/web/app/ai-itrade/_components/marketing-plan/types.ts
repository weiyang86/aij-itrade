import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import type { MarketingEnterprise } from "../marketing-workbench/types";
import type { MarketingPlanNavigation } from "../marketing-experience/plan-tabs";

/** Wire projection follows C's production marketing-plan/types.ts and serializer.ts. */
export type SourceSelector = Readonly<{ kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId?: string }>;
export type PlanSource = Readonly<{
  sourceId: string; kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId: string | null;
  title: string; contentSha256: string; authorMemberId: string; fileId: string | null; fileChecksum: string | null;
  parserVersion: string | null; pages: readonly Readonly<{ page: number; start: number; end: number }>[];
}>;
export type PlanObservation = Readonly<{ text: string; sourceId: string; sourceRevision: number; quote: string; start: number; end: number }>;
export type PlanContent = Readonly<{
  observations: readonly PlanObservation[]; toVerify: readonly string[]; audienceHypotheses: readonly string[];
  contentThemes: readonly string[]; nextSteps: readonly string[];
}>;
export type PlanSummary = Readonly<{
  planId: string; recordId: string; enterpriseId: string; sourceRevision: number; taskDigest: string; sourceIsCurrent: boolean;
  taskCompatibility?: Readonly<{ currentRevision: number; contentUnchanged: boolean }>;
  sources: readonly PlanSource[]; status: "queued" | "running" | "succeeded" | "failed"; resultRevision: number;
  requestedByCurrentMember: boolean; runId: string | null; traceId: string | null; promptVersion: "itrade-marketing-plan/v1";
  failure: "MODEL_FAILED" | "MODEL_REFUSED" | "MODEL_OUTPUT_INVALID" | null; outcomeUncertain: boolean;
  capabilities: Readonly<{ canRefresh: boolean; canEdit: boolean; canExport: boolean }>; createdAt: string; updatedAt: string;
}>;
export type PlanVersion = Readonly<{
  revision: number; content: PlanContent; origin: "generated" | "edited"; actorMemberId: string;
  runId: string; traceId: string | null; promptVersion: "itrade-marketing-plan/v1"; createdAt: string;
}>;
export type PlanDetail = Readonly<{ plan: PlanSummary; versions: readonly PlanVersion[] }>;
export type PlanPage<T = PlanSummary> = Readonly<{ items: readonly T[]; total: number; page: number; pageSize: number }>;
export type PlanExport = Readonly<{ format: "ai-itrade-marketing-plan/v1"; exportedAt: string; plan: PlanSummary; version: PlanVersion }>;
export type PlanSubmit = Readonly<{ enterpriseId: string; expectedSourceRevision: number; sources: readonly SourceSelector[]; requestKey: string }>;
export type PlanSave = Readonly<{ enterpriseId: string; expectedRevision: number; content: PlanContent }>;

export interface MarketingPlanApi {
  sourceCandidates(enterpriseId: string, recordId: string, page: number, signal?: AbortSignal): Promise<PlanPage<PlanSource>>;
  list(enterpriseId: string, recordId: string, page: number, signal?: AbortSignal): Promise<PlanPage>;
  detail(enterpriseId: string, recordId: string, planId: string, signal?: AbortSignal): Promise<PlanDetail>;
  submit(recordId: string, body: PlanSubmit, signal?: AbortSignal): Promise<PlanDetail>;
  refresh(enterpriseId: string, recordId: string, planId: string, signal?: AbortSignal): Promise<PlanDetail>;
  save(recordId: string, planId: string, body: PlanSave, signal?: AbortSignal): Promise<PlanDetail>;
  exportVersion(enterpriseId: string, recordId: string, planId: string, revision: number, signal?: AbortSignal): Promise<PlanExport>;
  /** Consumes the unchanged one-use ORIGINAL SideEffectFence receipt before the host's guarded Blob sink. */
  deliverExport?(value: PlanExport): void;
}
export type PlanRights = Readonly<{ canView: boolean; canOperate: boolean; canExport: boolean; canExecute: boolean; canReadRun: boolean }>;
export type MarketingPlanPanelProps = Readonly<{
  api: MarketingPlanApi | null; sessionKey: string; enterprise: (MarketingEnterprise & { canExport: boolean }) | null;
  task: SavedMarketingTask | null; rights: PlanRights; sourceDirty: boolean; sourceBusy?: boolean; readOnly?: boolean;
  navigation?: MarketingPlanNavigation;
  /** View-only continuation; original host gates source, unsaved input and pending work. */
  onContinueToContent?: () => void;
  onSelectionChange?: (selection: Readonly<{ plan: PlanSummary; version: PlanVersion }> | null, interaction: Readonly<{ dirty: boolean; pending: boolean }>) => void;
}>;
