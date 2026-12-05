import type { TradeDraft } from "../types";
import { ANALYSIS_PROMPT_VERSION, type AnalysisDetail, type AnalysisReview, type AnalysisReviewVersion, type AnalysisSuggestion, type AnalysisSummary } from "./types";

const invalid = (): never => { throw new Error("Invalid trade analysis source"); };
export const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export const validRevision = (value: unknown, min = 1): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= 2_147_483_647;
function text(value: unknown, max: number, blank = false): asserts value is string {
  if (typeof value !== "string" || value.length > max || (!blank && !value.trim()) || value.includes("\0")) invalid();
}
export function validateAnalysisSummary(row: AnalysisSummary, enterpriseId: string, recordId: string) {
  if (!row || !validId(row.id) || row.enterpriseId !== enterpriseId || row.recordId !== recordId || !validRevision(row.sourceRevision)
    || typeof row.sourceIsCurrent !== "boolean" || typeof row.requestedByCurrentMember !== "boolean"
    || ![null, "queued", "running", "succeeded", "failed", "unknown"].includes(row.status)
    || !(row.runId === null || validId(row.runId)) || (row.runId === null) !== (row.status === null)
    || ![ANALYSIS_PROMPT_VERSION, "itrade-trade-analysis/v2"].includes(row.promptVersion) || !validRevision(row.reviewRevision, 0)
    || !(row.parseErrorCode === null || (typeof row.parseErrorCode === "string" && row.parseErrorCode.length <= 120))
    || !Number.isFinite(Date.parse(row.createdAt)) || !Number.isFinite(Date.parse(row.updatedAt))) invalid();
  return row;
}
export function validateAnalysisReview(value: AnalysisReview, suggestion?: AnalysisSuggestion) {
  if (!value) invalid();
  text(value.summary, 1200, true);
  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 6 || new Set(value.items.map(item => item.id)).size !== value.items.length) invalid();
  if (suggestion && value.items.length !== suggestion.items.length) invalid();
  for (const item of value.items) {
    if (!validId(item.id) || !["observation", "data-gap", "logistics-check", "business-background", "business-value"].includes(item.kind)) invalid();
    text(item.title, 120); text(item.detail, 500);
    if (suggestion && !suggestion.items.some(original => original.id === item.id && original.kind === item.kind)) invalid();
  }
  return value;
}
export function validateAnalysisSuggestion(value: AnalysisSuggestion, source?: TradeDraft, version = "itrade-trade-analysis/v1") {
  validateAnalysisReview(value);
  if (!["contract", "invoice", "packing-list", "customs", "other"].includes(value.documentType) || (source && value.documentType !== source.documentType)) invalid();
  if (version === "itrade-trade-analysis/v1" && (!["contract", "invoice", "packing-list"].includes(value.documentType)
    || value.items.some(item => item.kind === "business-background" || item.kind === "business-value"))) invalid();
  if (version === "itrade-trade-analysis/v2" && (value.items.length < 3 || value.items.filter(item => item.kind === "business-background").length !== 1
    || value.items.filter(item => item.kind === "business-value").length !== 1)) invalid();
  text(value.summary, 1200);
  for (const item of value.items) {
    text(item.quote, 500);
    if (!validRevision(item.occurrence) || !validRevision(item.start, 0) || item.end !== item.start + item.quote.length) invalid();
    if (source) {
      let offset = -1;
      // Overlapping occurrences are counted just as by the server's exact UTF-16 search.
      for (let index = 0; index < item.occurrence; index++) { offset = source.text.indexOf(item.quote, offset + 1); if (offset < 0) invalid(); }
      if (offset !== item.start || source.text.slice(item.start, item.end) !== item.quote) invalid();
    }
  }
  return value;
}
export function validateAnalysisReviewVersion(value: AnalysisReviewVersion, suggestion?: AnalysisSuggestion) {
  validateAnalysisReview(value, suggestion);
  if (!validRevision(value.revision) || !validId(value.confirmedBy) || !Number.isFinite(Date.parse(value.confirmedAt))) invalid();
  return value;
}
export function validateAnalysisDetail(value: AnalysisDetail, enterpriseId: string, recordId: string, expectedId?: string) {
  const row = validateAnalysisSummary(value?.analysis, enterpriseId, recordId), source = value.source;
  if ((expectedId && row.id !== expectedId) || !source || source.revision !== row.sourceRevision
    || !source.draft || typeof source.draft.text !== "string" || source.draft.text.length > 100_000 || source.draft.text.includes("\0")
    || !Array.isArray(source.draft.fields) || source.draft.fields.length > 50 || new Set(source.draft.fields.map(field => field.id)).size !== source.draft.fields.length
    || !["contract", "invoice", "packing-list", "customs", "other"].includes(source.draft.documentType)
    || source.draft.fields.some(field => !validId(field.id) || typeof field.label !== "string" || !field.label.trim() || field.label.length > 80 || field.label.includes("\0")
      || typeof field.value !== "string" || !field.value.trim() || field.value.length > 4000 || field.value.includes("\0") || field.provenance !== "manual")
    || (value.traceId !== undefined && !validId(value.traceId))) invalid();
  if (value.suggestion !== null) {
    validateAnalysisSuggestion(value.suggestion, source.draft, row.promptVersion);
    if (row.status !== "succeeded" || row.parseErrorCode) invalid();
  }
  if (value.review !== null) {
    if (!value.suggestion || value.review.revision !== row.reviewRevision) invalid();
    validateAnalysisReviewVersion(value.review, value.suggestion!);
  }
  if (!!value.review !== (row.reviewRevision > 0)) invalid();
  return value;
}
export const cloneReview = (value: AnalysisReview): AnalysisReview => ({ summary: value.summary,
  items: value.items.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })) });
export function analysisInputIssue(draft: TradeDraft): string {
  if (!["contract", "invoice", "packing-list", "customs", "other"].includes(draft.documentType) || !draft.text.trim()) return "请先保存文档原文。文字 PDF 可在第 2 步提取并保存；扫描件需提供可核对文字。";
  const fieldsJson = JSON.stringify(draft.fields), bytes = (value: string) => new TextEncoder().encode(value).length;
  if (draft.text.length > 60_000 || bytes(draft.text) > 180_000 || fieldsJson.length > 4000 || bytes(fieldsJson) > 4000
    || bytes(draft.text) + bytes(fieldsJson) + bytes(draft.documentType) > 184_032
    || draft.text.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(draft.text)) {
    return "已保存原文最多 6 万字符、180KB 文本；人工字段过多时请精简后重试。超限不会自动截断，模型容量另行核验。";
  }
  return "";
}
