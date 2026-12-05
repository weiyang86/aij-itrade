import { ANALYSIS_REPORT_TITLE, type ReportAnalysis, type ReportRecognition, type TradeReport } from "./reports-types";
import type { TradeDraft } from "./types";
import { validateAnalysisReviewVersion, validateAnalysisSuggestion } from "./trade-analysis/source";

const invalid = (): never => { throw new Error("Unexpected report recognition"); };
function object(value: unknown, keys: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, blank = false): string {
  return typeof value === "string" && value.length <= max && (blank || !!value.trim()) && !value.includes("\0") ? value : invalid();
}
function id(value: unknown) { return /^[A-Za-z0-9_-]+$/.test(text(value, 128)) ? value : invalid(); }
function integer(value: unknown, min: number, max: number): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max ? value : invalid();
}
function content(raw: unknown, suggestion: boolean): void {
  const value = object(raw, ["documentType", "summary", "fields"]);
  if (value.documentType !== "contract" && value.documentType !== "invoice" && value.documentType !== "packing-list" && value.documentType !== "customs" && value.documentType !== "other") return invalid();
  text(value.summary, 2000, !suggestion);
  if (!Array.isArray(value.fields) || value.fields.length > 16 || (suggestion && value.fields.length === 0)) return invalid();
  const ids = new Set();
  for (const rawField of value.fields) {
    const field = object(rawField, suggestion ? ["id", "label", "value", "quote", "occurrence", "start", "end"] : ["id", "label", "value"]);
    const key = id(field.id);
    if (ids.has(key)) return invalid();
    ids.add(key); text(field.label, 80); text(field.value, 4000);
    if (suggestion) {
      const quote = text(field.quote, 4000), start = integer(field.start, 0, 100_000), end = integer(field.end, 1, 100_000);
      integer(field.occurrence, 1, 100_000);
      if (end !== start + quote.length) return invalid();
    }
  }
}
export function validateRecognition(raw: unknown, selectedRevision: number): asserts raw is ReportRecognition {
  const value = object(raw, ["id", "runId", "traceId", "promptVersion", "sourceRevision", "reviewedRevision", "appliesToSelectedRevision", "suggestion", "review"]);
  id(value.id); id(value.runId); id(value.traceId);
  const source = integer(value.sourceRevision, 1, 2_147_483_646), reviewed = integer(value.reviewedRevision, 2, 2_147_483_647);
  if (!["itrade-trade-recognition/v1", "itrade-trade-recognition/v2"].includes(String(value.promptVersion)) || reviewed !== source + 1 || reviewed > selectedRevision
    || value.appliesToSelectedRevision !== (reviewed === selectedRevision)) return invalid();
  content(value.suggestion, true); content(value.review, false);
  if (value.promptVersion === "itrade-trade-recognition/v1" && (!["contract", "invoice", "packing-list"].includes((value.suggestion as ReportRecognition["suggestion"]).documentType)
    || !["contract", "invoice", "packing-list"].includes((value.review as ReportRecognition["review"]).documentType))) return invalid();
}

export function validateReportAnalysis(raw: unknown, selectedRevision: number, draft: TradeDraft): asserts raw is ReportAnalysis {
  const value = object(raw, ["id", "sourceRevision", "runId", "traceId", "promptVersion", "suggestion", "review"]);
  id(value.id); id(value.runId); id(value.traceId);
  if (integer(value.sourceRevision, 1, 2_147_483_647) !== selectedRevision || !["itrade-trade-analysis/v1", "itrade-trade-analysis/v2"].includes(String(value.promptVersion))) return invalid();
  const analysis = raw as ReportAnalysis;
  validateAnalysisSuggestion(analysis.suggestion, draft, analysis.promptVersion);
  validateAnalysisReviewVersion(analysis.review, analysis.suggestion);
}

export function validateAnalysisReport(report: TradeReport, enterpriseId: string, recordId: string, analysisId: string, analysisRevision: number) {
  if (!report || report.format !== "json" || report.formatVersion !== 3 || report.title !== ANALYSIS_REPORT_TITLE
    || report.enterpriseId !== enterpriseId || report.recordId !== recordId
    || report.snapshot?.formatVersion !== 3 || report.snapshot.format !== "json" || report.snapshot.title !== report.title
    || report.snapshot.enterprise.id !== enterpriseId || report.snapshot.source.recordId !== recordId
    || report.snapshot.source.sourceRevision !== report.sourceRevision || report.snapshot.createdBy !== report.createdBy
    || report.snapshot.createdAt !== report.createdAt) return invalid();
  validateReportAnalysis(report.snapshot.analysis, report.sourceRevision, report.snapshot.source.draft);
  if (report.snapshot.analysis.id !== analysisId || report.snapshot.analysis.review.revision !== analysisRevision
    || (report.analysisId !== undefined && report.analysisId !== analysisId)
    || (report.analysisRevision !== undefined && report.analysisRevision !== analysisRevision)) return invalid();
  if (report.snapshot.recognition !== undefined) validateRecognition(report.snapshot.recognition, report.sourceRevision);
}
