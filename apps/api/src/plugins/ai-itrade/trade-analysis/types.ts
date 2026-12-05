import type { TradeDraft } from "../trade-documents/types";
import type { AnalysisDocumentType, AnalysisPromptVersion } from "./model.port";

export type AnalysisItemKind = "observation" | "data-gap" | "logistics-check" | "business-background" | "business-value";
export type AnalysisReviewItem = { id: string; kind: AnalysisItemKind; title: string; detail: string };
export type AnalysisItem = AnalysisReviewItem & { quote: string; occurrence: number; start: number; end: number };
/** data-gap/logistics-check are always pending human verification, never trusted risk judgments. */
export type AnalysisSuggestion = { documentType: AnalysisDocumentType; summary: string; items: AnalysisItem[] };
export type AnalysisReview = { summary: string; items: AnalysisReviewItem[] };
export type ReviewVersion = AnalysisReview & { revision: number; confirmedBy: string; confirmedAt: string };
export type AnalysisSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; sourceIsCurrent: boolean;
  requestedByCurrentMember: boolean; runId: string | null;
  /** Direct original Run projection; unknown/failed never create a replacement request. */
  status: "queued" | "running" | "succeeded" | "failed" | "unknown" | null;
  promptVersion: AnalysisPromptVersion; parseErrorCode: "ANALYSIS_OUTPUT_INVALID" | null;
  reviewRevision: number; createdAt: string; updatedAt: string;
};
export type AnalysisDetail = { analysis: AnalysisSummary; source: { revision: number; draft: TradeDraft };
  suggestion: AnalysisSuggestion | null; review: ReviewVersion | null; traceId?: string };
export type AnalysisPage = { items: AnalysisSummary[]; total: number; page: number; pageSize: number };
export type AnalysisReviewPage = { items: ReviewVersion[]; total: number; page: number; pageSize: number };
/** Trusted fixed projection for the original Report owner, read in its existing BusinessScope transaction. */
export type ConfirmedAnalysisProjection = {
  id: string; sourceRevision: number; runId: string; traceId: string;
  promptVersion: AnalysisPromptVersion; source: { revision: number; draft: TradeDraft };
  suggestion: AnalysisSuggestion; review: ReviewVersion;
};
