import type { ManualTradeDraft, SavedTradeDocument, TradeDocumentsApi, TradeFileDownload } from "./documents-types";
import type { TradeStep } from "./types";
import type { AnalysisReviewVersion, AnalysisSuggestion } from "./trade-analysis/types";
import type { ReactNode } from "react";

export const REPORT_TITLE = "人工复核报告 / 未进行AI识别或风险分析";
export const AI_REPORT_TITLE = "人工复核报告 / 含AI识别来源，未进行风险分析";
export const ANALYSIS_REPORT_TITLE = "贸易分析建议报告 / 待人工核实，不构成合规结论";
export type ReportAnalysis = { id: string; sourceRevision: number; runId: string; traceId: string;
  promptVersion: "itrade-trade-analysis/v1" | "itrade-trade-analysis/v2"; suggestion: AnalysisSuggestion; review: AnalysisReviewVersion };
export type ReportReview = { documentType: ManualTradeDraft["documentType"]; summary: string; fields: { id: string; label: string; value: string }[] };
export type ReportSuggestion = { documentType: ReportReview["documentType"]; summary: string;
  fields: { id: string; label: string; value: string; quote: string; occurrence: number; start: number; end: number }[] };
export type ReportRecognition = { id: string; runId: string; traceId: string; promptVersion: "itrade-trade-recognition/v1" | "itrade-trade-recognition/v2";
  sourceRevision: number; reviewedRevision: number; appliesToSelectedRevision: boolean; suggestion: ReportSuggestion; review: ReportReview };
export type TradeReportSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number;
  format: "json"; formatVersion: 1 | 2 | 3; title: string; synthetic: boolean; createdBy: string; createdAt: string;
  analysisId?: string; analysisRevision?: number;
};
type SnapshotContent = {
  format: "json";
  enterprise: { id: string; name: string; synthetic: boolean };
  source: { recordId: string; sourceRevision: number; sourceMode: "text" | "file";
    filename?: string;
    versionActorMemberId: string; versionCreatedAt: string; step: TradeStep; draft: ManualTradeDraft;
    originalFile: { recordId: string; access: "original-document-file-endpoint"; status: "requires-original-file-authorization" } | null };
  createdBy: string; createdAt: string;
};
export type TradeReport = TradeReportSummary & { snapshot: SnapshotContent & (
  { title: typeof REPORT_TITLE; formatVersion: 1; recognition?: never; analysis?: never }
  | { title: typeof AI_REPORT_TITLE; formatVersion: 2; recognition: ReportRecognition; analysis?: never }
  | { title: typeof ANALYSIS_REPORT_TITLE; formatVersion: 3; analysis: ReportAnalysis; recognition?: ReportRecognition }
) };
export type TradeReportsPage = { items: TradeReportSummary[]; total: number; page: number; pageSize: number };
/** Host uses the existing SDK and the SAME SideEffectFence as its business boundary. */
export interface TradeReportsApi {
  create(recordId: string, input: { enterpriseId: string; sourceRevision: number; analysisId?: string; analysisRevision?: number }): Promise<TradeReport>;
  list(enterpriseId: string, recordId: string, page: number, pageSize: number): Promise<TradeReportsPage>;
  read(enterpriseId: string, recordId: string, reportId: string): Promise<TradeReport>;
  export(enterpriseId: string, recordId: string, reportId: string): Promise<TradeFileDownload>;
  word?(enterpriseId: string, recordId: string, reportId: string): Promise<TradeFileDownload>;
}
export type TradeReportsPort = { api: TradeReportsApi; onExport?: (file: TradeFileDownload) => void;
  renderEvidence?: (report: TradeReport) => ReactNode };
export interface TradeReportsPanelProps extends TradeReportsPort {
  analyses?: Pick<import("./trade-analysis/types").TradeAnalysisApi, "list" | "detail" | "review">;
  sourceDirty?: boolean;
  selection?: import("./trade-analysis/types").AnalysisSelection;
  document: Pick<SavedTradeDocument, "id" | "enterpriseId"> & { revision?: number };
  documentsApi: Pick<TradeDocumentsApi, "versions">;
  permissions: { view: boolean; operate: boolean; export: boolean };
  sessionKey: string;
}
