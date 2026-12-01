import { createHash } from "node:crypto";
import type { PlanContent, ResolvedPlanSource } from "./types";

export class PlanContentError extends Error { constructor() { super("MARKETING_PLAN_OUTPUT_INVALID"); } }
const fail = (): never => { throw new PlanContentError(); };
export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");
export function exactPlanObject(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail();
  const value = raw as Record<string, unknown>, actual = Object.keys(value);
  if (actual.length !== keys.length || actual.some(key => !keys.includes(key))) return fail();
  return value;
}
/** UTF-16 bounds match saved content.slice; reject malformed surrogate halves and unsafe controls. */
export function planText(raw: unknown, max = 300): string {
  if (typeof raw !== "string" || !raw.trim() || raw.length > max) return fail();
  for (let i = 0; i < raw.length; i++) {
    const unit = raw.charCodeAt(i);
    if (unit < 32 && unit !== 9 && unit !== 10 && unit !== 13) return fail();
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = raw.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return fail();
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return fail();
  }
  return raw;
}
const list = (raw: unknown): unknown[] => !Array.isArray(raw) || raw.length > 3 ? fail() : raw;
/** Reused for generated, manually edited AND persisted versions. Facts retain exact original evidence. */
export function validatePlanContent(raw: unknown, sources: readonly ResolvedPlanSource[]): PlanContent {
  try {
    const v = exactPlanObject(raw, ["observations", "toVerify", "audienceHypotheses", "contentThemes", "nextSteps"]);
    const observations = list(v.observations).map(rawItem => {
      const item = exactPlanObject(rawItem, ["text", "sourceId", "sourceRevision", "quote", "start", "end"]);
      const source = sources.find(s => s.documentId === item.sourceId && s.sourceRevision === item.sourceRevision);
      const quote = planText(item.quote);
      if (!source || !Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) || (item.start as number) < 0 ||
          (item.end as number) <= (item.start as number) || (item.end as number) > source.content.length ||
          source.content.slice(item.start as number, item.end as number) !== quote) return fail();
      return { text: planText(item.text), sourceId: source.documentId, sourceRevision: source.sourceRevision,
        quote, start: item.start as number, end: item.end as number };
    });
    return { observations, toVerify: list(v.toVerify).map(s => planText(s)), audienceHypotheses: list(v.audienceHypotheses).map(s => planText(s)),
      contentThemes: list(v.contentThemes).map(s => planText(s)), nextSteps: list(v.nextSteps).map(s => planText(s)) };
  } catch { return fail(); }
}
// Adapted from original trade-analysis/analysis-output.ts at baseline 447e79a. JSON.parse alone loses duplicate keys.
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
/** A byte/token budget belongs to the original runtime; this parser separately bounds work and structure. */
export function parseMarketingPlanOutput(raw: unknown, sources: readonly ResolvedPlanSource[]): PlanContent {
  try {
    if (typeof raw !== "string" || raw.length > 16000) return fail();
    const parsed: unknown = JSON.parse(raw);
    rejectDuplicateKeys(raw);
    const value = exactPlanObject(parsed, ["observations", "toVerify", "audienceHypotheses", "contentThemes", "nextSteps"]);
    const observations = list(value.observations).map(rawItem => {
      const item = exactPlanObject(rawItem, ["text", "sourceId", "sourceRevision", "quote", "occurrence"]);
      const source = sources.find(s => s.documentId === item.sourceId && s.sourceRevision === item.sourceRevision), quote = planText(item.quote);
      if (!source || !Number.isSafeInteger(item.occurrence) || (item.occurrence as number) < 1 || (item.occurrence as number) > 20) return fail();
      // As in original trade-analysis: count overlapping exact occurrences; only the server computes UTF-16 offsets.
      let start = -1;
      for (let i = 0; i < (item.occurrence as number); i++) { start = source.content.indexOf(quote, start + 1); if (start < 0) return fail(); }
      return { text: item.text, sourceId: item.sourceId, sourceRevision: item.sourceRevision, quote, start, end: start + quote.length };
    });
    return validatePlanContent({ ...value, observations }, sources);
  } catch { return fail(); }
}
