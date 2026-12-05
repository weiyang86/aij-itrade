import { ConflictException } from "@nestjs/common";
import { parseDraft } from "../trade-documents/dto";
import { RECOGNITION_PROMPT_VERSION, type ReportRecognition, type ReportReview, type ReportSuggestion, type RecognitionDocumentType } from "./types";

/** Bounded projection of A 024b508 recognition-output contract; no dependency on provider/private Run snapshots. */
export function invalidReport(): never { throw new ConflictException({ code: "TRADE_REPORT_SOURCE_INVALID" }); }
function object(value: unknown, keys: readonly string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) return invalidReport();
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, blank = false): string {
  if (typeof value !== "string" || value.length > max || (!blank && !value.trim()) || value.includes("\0")) return invalidReport();
  return value;
}
function id(value: unknown) {
  const result = text(value, 128);
  return /^[A-Za-z0-9_-]+$/.test(result) ? result : invalidReport();
}
function integer(value: unknown, min: number, max = 2_147_483_647): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max ? value : invalidReport();
}
function documentType(value: unknown): RecognitionDocumentType {
  return value === "contract" || value === "invoice" || value === "packing-list" || value === "customs" || value === "other" ? value : invalidReport();
}
function identity(value: Record<string, unknown>, ids: Set<string>) {
  const key = id(value.id);
  if (ids.has(key)) return invalidReport();
  ids.add(key);
  return { id: key, label: text(value.label, 80), value: text(value.value, 4000) };
}
function fields(value: unknown, min: number): unknown[] {
  return Array.isArray(value) && value.length >= min && value.length <= 16 ? value : invalidReport();
}
export function projectReview(raw: unknown): ReportReview {
  const value = object(raw, ["documentType", "summary", "fields"]), ids = new Set<string>();
  return { documentType: documentType(value.documentType), summary: text(value.summary, 2000, true),
    fields: fields(value.fields, 0).map(rawField => identity(object(rawField, ["id", "label", "value"]), ids)) };
}
export function projectSuggestion(raw: unknown, sourceText?: string): ReportSuggestion {
  const value = object(raw, ["documentType", "summary", "fields"]), ids = new Set<string>();
  return { documentType: documentType(value.documentType), summary: text(value.summary, 2000),
    fields: fields(value.fields, 1).map(rawField => {
      const field = object(rawField, ["id", "label", "value", "quote", "occurrence", "start", "end"]);
      const item = identity(field, ids), quote = text(field.quote, 4000);
      const occurrence = integer(field.occurrence, 1, 100_000), start = integer(field.start, 0, 100_000), end = integer(field.end, 1, 100_000);
      if (end !== start + quote.length) return invalidReport();
      if (sourceText !== undefined) {
        let offset = -1;
        for (let index = 0; index < occurrence; index++) {
          offset = sourceText.indexOf(quote, offset + 1);
          if (offset < 0) return invalidReport();
        }
        if (offset !== start || sourceText.slice(start, end) !== quote) return invalidReport();
      }
      return { id: item.id, label: item.label, value: item.value, quote, occurrence, start, end };
    }) };
}
export function projectRecognition(raw: unknown, selectedRevision: number): ReportRecognition {
  const value = object(raw, ["id", "runId", "traceId", "promptVersion", "sourceRevision", "reviewedRevision", "appliesToSelectedRevision", "suggestion", "review"]);
  const sourceRevision = integer(value.sourceRevision, 1, 2_147_483_646), reviewedRevision = integer(value.reviewedRevision, 2);
  if ((value.promptVersion !== RECOGNITION_PROMPT_VERSION && value.promptVersion !== "itrade-trade-recognition/v2") || reviewedRevision !== sourceRevision + 1 || reviewedRevision > selectedRevision
    || value.appliesToSelectedRevision !== (reviewedRevision === selectedRevision)) return invalidReport();
  if (value.promptVersion === RECOGNITION_PROMPT_VERSION && (!["contract", "invoice", "packing-list"].includes(projectSuggestion(value.suggestion).documentType)
    || !["contract", "invoice", "packing-list"].includes(projectReview(value.review).documentType))) return invalidReport();
  return { id: id(value.id), runId: id(value.runId), traceId: id(value.traceId), promptVersion: value.promptVersion,
    sourceRevision, reviewedRevision, appliesToSelectedRevision: reviewedRevision === selectedRevision,
    suggestion: projectSuggestion(value.suggestion), review: projectReview(value.review) };
}
export type RecognitionSourceRow = { id: string; runId: string | null; traceId: string | null; promptVersion: string;
  sourceRevision: number; reviewedRevision: number; suggestion: unknown; review: unknown; bindingValid: boolean;
  sourceDraft: unknown; reviewedDraft: unknown; reviewerMemberId: string | null; reviewedActorMemberId: string | null; parseErrorCode: string | null };
export function acceptedRecognition(row: RecognitionSourceRow, selectedRevision: number): ReportRecognition {
  if (row.bindingValid !== true || row.parseErrorCode !== null || !row.reviewerMemberId || row.reviewedActorMemberId !== row.reviewerMemberId) return invalidReport();
  let original, reviewed;
  try { original = parseDraft(row.sourceDraft); reviewed = parseDraft(row.reviewedDraft); } catch { return invalidReport(); }
  const suggestion = projectSuggestion(row.suggestion, original.text), review = projectReview(row.review);
  if (suggestion.documentType !== original.documentType || review.documentType !== reviewed.documentType
    || reviewed.text !== original.text || JSON.stringify(review.fields.map(field => ({ id: field.id, label: field.label.trim(), value: field.value })))
      !== JSON.stringify(reviewed.fields.map(field => ({ id: field.id, label: field.label, value: field.value })))) return invalidReport();
  return projectRecognition({ id: row.id, runId: row.runId, traceId: row.traceId, promptVersion: row.promptVersion,
    sourceRevision: row.sourceRevision, reviewedRevision: row.reviewedRevision, appliesToSelectedRevision: row.reviewedRevision === selectedRevision,
    suggestion, review }, selectedRevision);
}
