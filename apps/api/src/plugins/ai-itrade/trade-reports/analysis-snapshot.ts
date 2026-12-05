import { ConflictException } from "@nestjs/common";
import { parseDraft } from "../trade-documents/dto";
import type { TradeDraft, TradeStep } from "../trade-documents/types";
import { projectRecognition } from "./recognition-source";
import type { ReportRecognition } from "./types";
import { parseAnalysisReview, savedSuggestion, assertReviewIdentity } from "../trade-analysis/analysis-output";
import type { AnalysisSuggestion, AnalysisReviewItem } from "../trade-analysis/types";
import type { AnalysisPromptVersion } from "../trade-analysis/model.port";

export const ANALYSIS_REPORT_TITLE = "贸易分析建议报告 / 待人工核实，不构成合规结论";
type Item = AnalysisReviewItem;
export type AnalysisReportProjection = { id: string; sourceRevision: number; runId: string; traceId: string;
  promptVersion: AnalysisPromptVersion;
  suggestion: AnalysisSuggestion;
  review: { revision: number; summary: string; items: Item[]; confirmedBy: string; confirmedAt: string } };
/** Structural base avoids a recursive alias when the report owner's snapshot union adopts v3. */
export type AnalysisReportBase = { format: "json"; formatVersion?: 1 | 2 | 3;
  enterprise: { id: string; name: string; synthetic: boolean };
  source: { recordId: string; sourceRevision: number; sourceMode: "text" | "file";
    filename?: string;
    versionActorMemberId: string; versionCreatedAt: string; step: TradeStep; draft: TradeDraft;
    originalFile: { recordId: string; access: "original-document-file-endpoint"; status: "requires-original-file-authorization" } | null };
  createdBy: string; createdAt: string; recognition?: ReportRecognition };
export type AnalysisReportSnapshot = Omit<AnalysisReportBase, "formatVersion" | "recognition"> & {
  title: typeof ANALYSIS_REPORT_TITLE; formatVersion: 3; analysis: AnalysisReportProjection; recognition?: ReportRecognition };
const invalid = (): never => { throw new ConflictException({ code: "TRADE_REPORT_ANALYSIS_SOURCE_INVALID" }); };
function object(value: unknown, keys: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, blank = false): string {
  return typeof value === "string" && value.length <= max && (blank || !!value.trim()) && !value.includes("\0") ? value : invalid();
}
function id(value: unknown): string { const result = text(value, 128); return /^[A-Za-z0-9_-]+$/.test(result) ? result : invalid(); }
function integer(value: unknown, min: number): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= 2_147_483_647 ? value : invalid();
}
function items(value: unknown): unknown[] { return Array.isArray(value) && value.length >= 1 && value.length <= 6 ? value : invalid(); }
function item(raw: Record<string, unknown>, ids: Set<string>): Item {
  const key = id(raw.id);
  if (ids.has(key) || (raw.kind !== "observation" && raw.kind !== "data-gap" && raw.kind !== "logistics-check" && raw.kind !== "business-background" && raw.kind !== "business-value")) return invalid();
  ids.add(key);
  return { id: key, kind: raw.kind, title: text(raw.title, 120), detail: text(raw.detail, 500) };
}

/** Pure bounded projection only. The original report owner must obtain this projection from
 * readConfirmedInScope in its existing authorized transaction; this function does no authorization or storage. */
export function buildAnalysisReportSnapshot(base: AnalysisReportBase, analysisProjection: AnalysisReportProjection): AnalysisReportSnapshot {
  const value = object(analysisProjection, ["id", "sourceRevision", "runId", "traceId", "promptVersion", "suggestion", "review"]);
  const sourceRevision = integer(value.sourceRevision, 1), draft = parseDraft(base.source.draft);
  if (sourceRevision !== base.source.sourceRevision || (value.promptVersion !== "itrade-trade-analysis/v1" && value.promptVersion !== "itrade-trade-analysis/v2")) return invalid();
  const rawSuggestion = object(value.suggestion, ["documentType", "summary", "items"]), suggestionIds = new Set<string>();
  if ((rawSuggestion.documentType !== "contract" && rawSuggestion.documentType !== "invoice" && rawSuggestion.documentType !== "packing-list" && rawSuggestion.documentType !== "customs" && rawSuggestion.documentType !== "other")
    || rawSuggestion.documentType !== draft.documentType) return invalid();
  const suggestion: AnalysisReportProjection["suggestion"] = { documentType: rawSuggestion.documentType, summary: text(rawSuggestion.summary, 1200),
    items: items(rawSuggestion.items).map(raw => {
      const field = object(raw, ["id", "kind", "title", "detail", "quote", "occurrence", "start", "end"]), content = item(field, suggestionIds);
      const quote = text(field.quote, 500), occurrence = integer(field.occurrence, 1), start = integer(field.start, 0), end = integer(field.end, 1);
      if (end !== start + quote.length) return invalid();
      let offset = -1;
      for (let index = 0; index < occurrence; index++) { offset = draft.text.indexOf(quote, offset + 1); if (offset < 0) return invalid(); }
      if (offset !== start || draft.text.slice(start, end) !== quote) return invalid();
      return { ...content, quote, occurrence, start, end };
    }) };
  const rawReview = object(value.review, ["revision", "summary", "items", "confirmedBy", "confirmedAt"]), reviewIds = new Set<string>();
  const review: AnalysisReportProjection["review"] = { revision: integer(rawReview.revision, 1), summary: text(rawReview.summary, 1200, true),
    items: items(rawReview.items).map(raw => {
      const content = item(object(raw, ["id", "kind", "title", "detail"]), reviewIds);
      if (!suggestion.items.some(original => original.id === content.id && original.kind === content.kind)) return invalid();
      return content;
    }), confirmedBy: id(rawReview.confirmedBy), confirmedAt: text(rawReview.confirmedAt, 40) };
  if (review.items.length !== suggestion.items.length || !Number.isFinite(Date.parse(review.confirmedAt))) return invalid();
  try { savedSuggestion(suggestion, draft.text, draft.documentType, value.promptVersion); assertReviewIdentity(parseAnalysisReview({ summary: review.summary, items: review.items }), suggestion); }
  catch { return invalid(); }
  const analysis: AnalysisReportProjection = { id: id(value.id), sourceRevision, runId: id(value.runId), traceId: id(value.traceId),
    promptVersion: value.promptVersion, suggestion, review };
  return { title: ANALYSIS_REPORT_TITLE, format: "json", formatVersion: 3,
    enterprise: { id: base.enterprise.id, name: base.enterprise.name, synthetic: base.enterprise.synthetic },
    source: { recordId: base.source.recordId, sourceRevision, sourceMode: base.source.sourceMode,
      ...(base.source.filename !== undefined ? { filename: text(base.source.filename, 1024) } : {}),
      versionActorMemberId: base.source.versionActorMemberId, versionCreatedAt: base.source.versionCreatedAt, step: base.source.step, draft,
      originalFile: base.source.originalFile ? { recordId: base.source.recordId, access: "original-document-file-endpoint", status: "requires-original-file-authorization" } : null },
    createdBy: base.createdBy, createdAt: base.createdAt,
    ...(base.recognition !== undefined ? { recognition: projectRecognition(base.recognition, sourceRevision) } : {}), analysis };
}
