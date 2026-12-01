import { validateSource } from "../industry-catalog/model";
import type { CorrectionAttempt, CorrectionDetail, CorrectionResult, CorrectionSource } from "./types";
const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$(?![\s\S])/.test(v);
const integer = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const date = (v: unknown) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$(?![\s\S])/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
function invalid(): never { throw new Error("修正响应格式无效，请重新核验历史。"); }
function exact(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length !== keys.length || Object.keys(raw).some(k => !keys.includes(k))) return invalid();
  return raw as Record<string, unknown>;
}
const detailKeys = ["row", "originalInputAvailable", "maxAttempts", "resolved", "attempts"];
function decode(raw: unknown, result: boolean, rowId?: string): CorrectionDetail | CorrectionResult {
  const v = exact(raw, result ? [...detailKeys, "idempotentReplay"] : detailKeys);
  const r = exact(v.row, ["rowId", "batchId", "rowNumber", "inputDigest", "originalStatus", "errorCode"]);
  if (!id(r.rowId) || (rowId !== undefined && r.rowId !== rowId) || !id(r.batchId) || !integer(r.rowNumber, 1, 10) || !hash(r.inputDigest) ||
    r.originalStatus !== "invalid" || r.errorCode !== "INVALID_DOCUMENT_FIELDS" || v.originalInputAvailable !== false || v.maxAttempts !== 3 || typeof v.resolved !== "boolean" ||
    !Array.isArray(v.attempts) || v.attempts.length > 3 || (result && (typeof v.idempotentReplay !== "boolean" || v.attempts.length === 0))) return invalid();
  v.attempts.forEach((value, i) => {
    const a = exact(value, ["id", "attemptNumber", "inputDigest", "status", "documentId", "revision", "checksum", "errorCode", "createdAt"]);
    if (!id(a.id) || a.attemptNumber !== i + 1 || !hash(a.inputDigest) || !date(a.createdAt)) return invalid();
    if (a.status === "failed") {
      if (a.documentId !== null || a.revision !== null || a.checksum !== null || a.errorCode !== "INVALID_DOCUMENT_FIELDS") return invalid();
    } else if (!["imported", "duplicate"].includes(String(a.status)) || !id(a.documentId) || !integer(a.revision, 1) || !hash(a.checksum) || a.errorCode !== null || i !== (v.attempts as unknown[]).length - 1) return invalid();
  });
  if (new Set(v.attempts.map(a => a.id)).size !== v.attempts.length || v.resolved !== v.attempts.some(a => a.status !== "failed")) return invalid();
  return raw as CorrectionDetail | CorrectionResult;
}
export function decodeCorrectionDetail(raw: unknown, rowId?: string): CorrectionDetail { return decode(raw, false, rowId); }
export function decodeCorrectionResult(raw: unknown, rowId?: string): CorrectionResult { return decode(raw, true, rowId) as CorrectionResult; }
export async function decodeCorrectionSource(raw: unknown, expected: { rowId: string; batchId: string; attempt: CorrectionAttempt }): Promise<CorrectionSource> {
  const v = exact(raw, ["rowId", "batchId", "attemptId", "documentId", "documentCode", "revision", "checksum", "title", "content", "savedAt", "sourceState"]);
  if (expected.attempt.status === "failed" || v.attemptId !== expected.attempt.id || v.batchId !== expected.batchId || !date(v.savedAt) ||
    typeof v.documentCode !== "string" || v.documentCode.length > 80 || typeof v.title !== "string" || v.title.length > 160 || typeof v.content !== "string" || v.content.length > 50000) return invalid();
  await validateSource(raw, { id: expected.rowId, documentId: expected.attempt.documentId, revision: expected.attempt.revision, checksum: expected.attempt.checksum });
  return raw as CorrectionSource;
}
