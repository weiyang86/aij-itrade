import type { TradeDraft, TradePanelActivity } from "../types";
import type { TradeReport, TradeReportsApi } from "../reports-types";

export const ANALYSIS_PROMPT_VERSION = "itrade-trade-analysis/v1";
export type AnalysisKind = "observation" | "data-gap" | "logistics-check" | "business-background" | "business-value";
export type AnalysisItem = { id: string; kind: AnalysisKind; title: string; detail: string };
export type AnalysisReview = { summary: string; items: AnalysisItem[] };
export type AnalysisSuggestion = Omit<AnalysisReview, "items"> & { documentType: TradeDraft["documentType"];
  items: (AnalysisItem & { quote: string; occurrence: number; start: number; end: number })[] };
export type AnalysisReviewVersion = AnalysisReview & { revision: number; confirmedBy: string; confirmedAt: string };
export type AnalysisSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; sourceIsCurrent: boolean;
  requestedByCurrentMember: boolean; runId: string | null; status: "queued" | "running" | "succeeded" | "failed" | "unknown" | null;
  promptVersion: typeof ANALYSIS_PROMPT_VERSION | "itrade-trade-analysis/v2"; parseErrorCode: string | null; reviewRevision: number;
  createdAt: string; updatedAt: string;
};
export type AnalysisDocument = { id: string; revision: number; draft: TradeDraft; synthetic?: boolean };
export type AnalysisSelection = { enterpriseId: string; recordId: string; sourceRevision: number; analysisId: string };
export type AnalysisDetail = { analysis: AnalysisSummary; source: { revision: number; draft: TradeDraft };
  suggestion: AnalysisSuggestion | null; review: AnalysisReviewVersion | null; traceId?: string };
export type AnalysisPage = { items: AnalysisSummary[]; total: number; page: number; pageSize: number };
export type AnalysisReviewsPage = { items: AnalysisReviewVersion[]; total: number; page: number; pageSize: number };
export interface TradeAnalysisApi {
  submit(recordId: string, input: { enterpriseId: string; expectedRevision: number; idempotencyKey: string }, signal?: AbortSignal): Promise<AnalysisDetail>;
  list(enterpriseId: string, recordId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<AnalysisPage>;
  detail(enterpriseId: string, recordId: string, analysisId: string, signal?: AbortSignal): Promise<AnalysisDetail>;
  refresh(enterpriseId: string, recordId: string, analysisId: string, signal?: AbortSignal): Promise<AnalysisDetail>;
  review(recordId: string, analysisId: string, input: { enterpriseId: string; expectedReviewRevision: number; review: AnalysisReview }, signal?: AbortSignal): Promise<AnalysisDetail>;
  reviews(enterpriseId: string, recordId: string, analysisId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<AnalysisReviewsPage>;
  reviewVersion(enterpriseId: string, recordId: string, analysisId: string, revision: number, signal?: AbortSignal): Promise<AnalysisReviewVersion>;
  /** Optional bridge to the ORIGINAL report owner; never a new analysis report endpoint. */
  createReport?: TradeReportsApi["create"];
}
export type TradeAnalysisPort = { api: TradeAnalysisApi; executeAllowed: boolean; readRunAllowed: boolean;
  onReportCreated?: (report: TradeReport) => void };
export type AnalysisPanelProps = TradeAnalysisPort & { enterprise: { id: string; name: string }; document: AnalysisDocument | null;
  permissions: { view: boolean; operate: boolean; export: boolean }; sessionKey: string;
  /** Presentation only: both stages share this controller, immutable source and editor. */
  view?: "business" | "risk";
  onSelectionChange?: (selection: AnalysisSelection) => void;
  onActivityChange?: (activity: TradePanelActivity) => void };
