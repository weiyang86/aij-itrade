import { BadRequestException } from "@nestjs/common";
import { identifier, parseQuery } from "../trade-documents/dto";
import { exactObject, parseRecognitionReview, type RecognitionReview, type RecognitionSuggestion } from "./recognition-output";
import type { TRADE_RECOGNITION_PROMPT_VERSION } from "./model.port";

const invalid = () => new BadRequestException({ code: "TRADE_RECOGNITION_INPUT_INVALID" });
export function expectedRevision(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 2147483646) throw invalid();
  return value;
}
export function parseSubmit(raw: unknown) {
  try {
    const value = exactObject(raw, ["enterpriseId", "expectedRevision", "idempotencyKey"]);
    if (typeof value.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(value.idempotencyKey)) throw invalid();
    return { enterpriseId: identifier(value.enterpriseId), expectedRevision: expectedRevision(value.expectedRevision), idempotencyKey: value.idempotencyKey };
  } catch { throw invalid(); }
}
export function parseReview(raw: unknown) {
  try {
    const value = exactObject(raw, ["enterpriseId", "expectedRevision", "review"]);
    return { enterpriseId: identifier(value.enterpriseId), expectedRevision: expectedRevision(value.expectedRevision), review: parseRecognitionReview(value.review) };
  } catch { throw invalid(); }
}
export const parseRecognitionQuery = parseQuery;
export type RecognitionSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; sourceIsCurrent: boolean;
  requestedByCurrentMember: boolean; runId: string | null;
  /** Direct projection of original ai_agent_run, including unknown; null means no bound run. */
  status: "queued" | "running" | "succeeded" | "failed" | "unknown" | null;
  promptVersion: typeof TRADE_RECOGNITION_PROMPT_VERSION;
  parseErrorCode: "RECOGNITION_OUTPUT_INVALID" | null;
  reviewedRevision: number | null; createdAt: string; updatedAt: string;
};
export type RecognitionDetail = { recognition: RecognitionSummary; suggestion: RecognitionSuggestion | null;
  review: RecognitionReview | null; reviewerMemberId: string | null;
  /** Model trace and usage are returned from the original bridge only; never persisted as a second ledger. */
  traceId?: string; modelCode?: string; providerCode?: string;
};
export type RecognitionPage = { items: RecognitionSummary[]; total: number; page: number; pageSize: number };
