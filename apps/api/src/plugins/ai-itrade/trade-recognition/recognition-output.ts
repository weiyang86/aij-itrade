import type { RecognitionDocumentType } from "./model.port";

export type RecognitionField = { id: string; label: string; value: string; quote: string; occurrence: number; start: number; end: number };
export type RecognitionSuggestion = { documentType: RecognitionDocumentType; summary: string; fields: RecognitionField[] };
export type RecognitionReview = { documentType: RecognitionDocumentType; summary: string; fields: { id: string; label: string; value: string }[] };
export class RecognitionOutputError extends Error {
  constructor() { super("RECOGNITION_OUTPUT_INVALID"); }
}
const fail = (): never => { throw new RecognitionOutputError(); };
export function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) return fail();
  return value as Record<string, unknown>;
}
export function boundedText(value: unknown, max: number, blank = false): string {
  if (typeof value !== "string" || value.length > max || (!blank && !value.trim()) || value.includes("\0")) return fail();
  return value;
}
export function recognitionType(value: unknown): RecognitionDocumentType {
  if (value !== "contract" && value !== "invoice" && value !== "packing-list" && value !== "customs" && value !== "other") return fail();
  return value;
}
function fieldIdentity(value: Record<string, unknown>, ids: Set<string>) {
  const id = boundedText(value.id, 128);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id)) return fail();
  ids.add(id);
  return { id, label: boundedText(value.label, 80), value: boundedText(value.value, 4000) };
}
function rejectDuplicateKeys(raw: string) {
  // JSON.parse has already validated grammar; scan only strings and structural tokens.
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
/** Quotes are exact saved-source substrings. Offsets are server-computed UTF-16 [start,end). */
export function parseRecognitionOutput(raw: string, sourceText: string, expectedType: RecognitionDocumentType): RecognitionSuggestion {
  if (typeof raw !== "string" || raw.length > 100_000 || !sourceText.trim()) return fail();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return fail(); }
  rejectDuplicateKeys(raw);
  const value = exactObject(parsed, ["documentType", "summary", "fields"]);
  const documentType = recognitionType(value.documentType);
  if (documentType !== expectedType || !Array.isArray(value.fields) || value.fields.length < 1 || value.fields.length > 16) return fail();
  const ids = new Set<string>();
  const fields = value.fields.map(rawField => {
    const field = exactObject(rawField, ["id", "label", "value", "quote", "occurrence"]);
    const identity = fieldIdentity(field, ids), quote = boundedText(field.quote, 4000);
    const first = sourceText.indexOf(quote);
    if (first < 0) return fail();
    const repeated = sourceText.indexOf(quote, first + 1) >= 0;
    const occurrence = field.occurrence === undefined && !repeated ? 1 : field.occurrence;
    if (typeof occurrence !== "number" || !Number.isInteger(occurrence) || occurrence < 1 || occurrence > sourceText.length) return fail();
    let start = first;
    for (let index = 1; index < occurrence; index++) {
      start = sourceText.indexOf(quote, start + 1);
      if (start < 0) return fail();
    }
    return { ...identity, quote, occurrence, start, end: start + quote.length };
  });
  return { documentType, summary: boundedText(value.summary, 2000), fields };
}
/** Human content remains separate from the immutable model suggestion and its quotes. */
export function parseRecognitionReview(raw: unknown): RecognitionReview {
  const value = exactObject(raw, ["documentType", "summary", "fields"]);
  const documentType = recognitionType(value.documentType);
  if (!Array.isArray(value.fields) || value.fields.length > 16) return fail();
  const ids = new Set<string>();
  return { documentType, summary: boundedText(value.summary, 2000, true), fields: value.fields.map(rawField => fieldIdentity(exactObject(rawField, ["id", "label", "value"]), ids)) };
}
