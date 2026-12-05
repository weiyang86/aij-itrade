import type { TradeDraft, TradeStep } from "../trade-documents/types";
import type { AnalysisReportSnapshot } from "./analysis-snapshot";

export const REPORT_TITLE = "人工复核报告 / 未进行AI识别或风险分析";
export const REPORT_FORMAT_VERSION = 1;
export const AI_REPORT_TITLE = "人工复核报告 / 含AI识别来源，未进行风险分析";
export const RECOGNITION_PROMPT_VERSION = "itrade-trade-recognition/v1";
export type RecognitionDocumentType = "contract" | "invoice" | "packing-list" | "customs" | "other";
export type ReportReview = { documentType: RecognitionDocumentType; summary: string; fields: { id: string; label: string; value: string }[] };
export type ReportSuggestion = { documentType: RecognitionDocumentType; summary: string;
  fields: { id: string; label: string; value: string; quote: string; occurrence: number; start: number; end: number }[] };
export type ReportRecognition = { id: string; runId: string; traceId: string; promptVersion: typeof RECOGNITION_PROMPT_VERSION | "itrade-trade-recognition/v2";
  sourceRevision: number; reviewedRevision: number; appliesToSelectedRevision: boolean; suggestion: ReportSuggestion; review: ReportReview };
interface SnapshotContent {
  format: "json";
  enterprise: { id: string; name: string; synthetic: boolean };
  source: { recordId: string; sourceRevision: number; sourceMode: "text" | "file";
    filename?: string;
    versionActorMemberId: string; versionCreatedAt: string; step: TradeStep;
    draft: TradeDraft;
    /** Not a URL or a FileAsset credential. Original endpoint independently authorizes every download. */
    originalFile: { recordId: string; access: "original-document-file-endpoint"; status: "requires-original-file-authorization" } | null };
  createdBy: string; createdAt: string;
}
export type TradeReportSnapshot = SnapshotContent & (
  { title: typeof REPORT_TITLE; formatVersion: 1; recognition?: never }
  | { title: typeof AI_REPORT_TITLE; formatVersion: 2; recognition: ReportRecognition }
  | AnalysisReportSnapshot
);
export interface TradeReportSummary {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number;
  format: "json"; formatVersion: 1 | 2 | 3; title: typeof REPORT_TITLE | typeof AI_REPORT_TITLE | AnalysisReportSnapshot["title"]; synthetic: boolean;
  analysisId?: string; analysisRevision?: number;
  createdBy: string; createdAt: string;
}
export interface TradeReportDto extends TradeReportSummary { snapshot: TradeReportSnapshot }
export interface TradeReportsPage { items: TradeReportSummary[]; total: number; page: number; pageSize: number }
