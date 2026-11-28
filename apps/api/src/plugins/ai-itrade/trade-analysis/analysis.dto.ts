import { BadRequestException } from "@nestjs/common";
import { identifier, parseQuery } from "../trade-documents/dto";
import { exactObject } from "../trade-recognition/recognition-output";
import { parseAnalysisReview } from "./analysis-output";

const invalid = () => new BadRequestException({ code: "TRADE_ANALYSIS_INPUT_INVALID" });
export function revision(value: unknown, allowZero = false): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > 2147483646) throw invalid();
  return value;
}
export function parseSubmit(raw: unknown) {
  try {
    const value = exactObject(raw, ["enterpriseId", "expectedRevision", "idempotencyKey"]);
    if (typeof value.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(value.idempotencyKey)) throw invalid();
    return { enterpriseId: identifier(value.enterpriseId), expectedRevision: revision(value.expectedRevision), idempotencyKey: value.idempotencyKey };
  } catch { throw invalid(); }
}
export function parseReview(raw: unknown) {
  try {
    const value = exactObject(raw, ["enterpriseId", "expectedReviewRevision", "review"]);
    return { enterpriseId: identifier(value.enterpriseId), expectedReviewRevision: revision(value.expectedReviewRevision, true), review: parseAnalysisReview(value.review) };
  } catch { throw invalid(); }
}
export function parseReviewRevision(raw: unknown): number {
  if (typeof raw !== "string" || !/^[1-9]\d{0,9}$/.test(raw)) throw invalid();
  return revision(Number(raw));
}
export const parseAnalysisQuery = parseQuery;
