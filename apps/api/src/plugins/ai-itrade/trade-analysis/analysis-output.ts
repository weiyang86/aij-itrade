import { boundedText, exactObject, recognitionType } from "../trade-recognition/recognition-output";
import type { AnalysisDocumentType, AnalysisPromptVersion } from "./model.port";
import type { AnalysisReview, AnalysisReviewItem, AnalysisSuggestion } from "./types";

export class AnalysisOutputError extends Error { constructor() { super("ANALYSIS_OUTPUT_INVALID"); } }
const fail = (): never => { throw new AnalysisOutputError(); };
export const analysisDocumentType = recognitionType;
function identity(raw: unknown, ids: Set<string>): AnalysisReviewItem {
  const value = exactObject(raw, ["id", "kind", "title", "detail"]);
  const id = boundedText(value.id, 128);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id) || (value.kind !== "observation" && value.kind !== "data-gap" && value.kind !== "logistics-check" && value.kind !== "business-background" && value.kind !== "business-value")) return fail();
  ids.add(id);
  return { id, kind: value.kind, title: boundedText(value.title, 120), detail: boundedText(value.detail, 500) };
}
// Adapted from recognition-output at 6fcc009; keep duplicate-key rejection for this distinct output shape.
function rejectDuplicateKeys(raw: string) {
  const stack: { object: boolean; key: boolean; keys: Set<string> }[] = [];
  for (const match of raw.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}[\],:]/g)) {
    const token = match[0], frame = stack.at(-1);
    if (token === "{" || token === "[") stack.push({ object: token === "{", key: true, keys: new Set() });
    else if (token === "}" || token === "]") stack.pop();
    else if (token === "," && frame?.object) frame.key = true;
    else if (token.startsWith('"') && frame?.object && frame.key) {
      const key = JSON.parse(token) as string;
      if (frame.keys.has(key)) return fail();
      frame.keys.add(key); frame.key = false;
    }
  }
}
/** Only exact saved text is evidence. Server computes UTF-16 offsets, including overlapping occurrences. */
export function parseAnalysisOutput(raw: string, sourceText: string, expectedType: AnalysisDocumentType, version: AnalysisPromptVersion = "itrade-trade-analysis/v1"): AnalysisSuggestion {
  try {
    if (typeof raw !== "string" || raw.length > 64_000 || !sourceText.trim()) return fail();
    const parsed: unknown = JSON.parse(raw);
    rejectDuplicateKeys(raw);
    const value = exactObject(parsed, ["documentType", "summary", "items"]);
    const documentType = analysisDocumentType(value.documentType);
    if (documentType !== expectedType || !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 6) return fail();
    const ids = new Set<string>();
    const items = value.items.map(rawItem => {
      const item = exactObject(rawItem, ["id", "kind", "title", "detail", "quote", "occurrence"]);
      const base = identity({ id: item.id, kind: item.kind, title: item.title, detail: item.detail }, ids);
      const quote = boundedText(item.quote, 500), first = sourceText.indexOf(quote);
      if (first < 0) return fail();
      const occurrence = item.occurrence === undefined && sourceText.indexOf(quote, first + 1) < 0 ? 1 : item.occurrence;
      if (typeof occurrence !== "number" || !Number.isSafeInteger(occurrence) || occurrence < 1 || occurrence > sourceText.length) return fail();
      let start = first;
      for (let index = 1; index < occurrence; index++) { start = sourceText.indexOf(quote, start + 1); if (start < 0) return fail(); }
      return { ...base, quote, occurrence, start, end: start + quote.length };
    });
    if (version === "itrade-trade-analysis/v1" && (!["contract", "invoice", "packing-list"].includes(documentType)
      || items.some(item => item.kind === "business-background" || item.kind === "business-value"))) return fail();
    if (version === "itrade-trade-analysis/v2" && (items.length < 3 || items.filter(item => item.kind === "business-background").length !== 1
      || items.filter(item => item.kind === "business-value").length !== 1)) return fail();
    return { documentType, summary: boundedText(value.summary, 1200), items };
  } catch { return fail(); }
}
export function parseAnalysisReview(raw: unknown): AnalysisReview {
  try {
    const value = exactObject(raw, ["summary", "items"]);
    if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 6) return fail();
    const ids = new Set<string>();
    return { summary: boundedText(value.summary, 1200, true), items: value.items.map(item => identity(item, ids)) };
  } catch { return fail(); }
}
export function assertReviewIdentity(review: AnalysisReview, suggestion: AnalysisSuggestion) {
  if (review.items.length !== suggestion.items.length || review.items.some(item => !suggestion.items.some(original => original.id === item.id && original.kind === item.kind))) return fail();
}
/** Revalidate stored output against its immutable source rather than trusting persisted JSON/offsets. */
export function savedSuggestion(raw: unknown, sourceText: string, documentType: AnalysisDocumentType, version: AnalysisPromptVersion = "itrade-trade-analysis/v1"): AnalysisSuggestion {
  try {
    const value = exactObject(raw, ["documentType", "summary", "items"]);
    if (!Array.isArray(value.items)) return fail();
    const originals = value.items.map(item => exactObject(item, ["id", "kind", "title", "detail", "quote", "occurrence", "start", "end"]));
    const parsed = parseAnalysisOutput(JSON.stringify({ ...value, items: originals.map(({ start: _start, end: _end, ...item }) => item) }), sourceText, documentType, version);
    if (parsed.items.some((item, index) => item.occurrence !== originals[index].occurrence || item.start !== originals[index].start || item.end !== originals[index].end)) return fail();
    return parsed;
  } catch { return fail(); }
}
