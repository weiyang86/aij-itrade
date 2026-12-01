import type { Source } from "../industry-catalog/types";
export type CorrectionAttempt = { id: string; attemptNumber: number; inputDigest: string; status: "imported" | "duplicate" | "failed";
  documentId: string | null; revision: number | null; checksum: string | null; errorCode: "INVALID_DOCUMENT_FIELDS" | null; createdAt: string };
export type CorrectionDetail = { row: { rowId: string; batchId: string; rowNumber: number; inputDigest: string; originalStatus: "invalid"; errorCode: "INVALID_DOCUMENT_FIELDS" };
  originalInputAvailable: false; maxAttempts: 3; resolved: boolean; attempts: readonly CorrectionAttempt[] };
export type CorrectionResult = CorrectionDetail & { idempotentReplay: boolean };
export type CorrectionSource = Source & { attemptId: string };
export type CorrectionInput = { documentCode: string; title: string; content: string };
export interface CatalogCorrectionsApi {
  detail(enterpriseId: string, rowId: string, signal?: AbortSignal): Promise<CorrectionDetail>;
  correct(enterpriseId: string, rowId: string, input: CorrectionInput, idempotencyKey: string, expectedAttempt: number, signal?: AbortSignal): Promise<CorrectionResult>;
  source(enterpriseId: string, rowId: string, attemptId: string, signal?: AbortSignal): Promise<CorrectionSource>;
}
export type CatalogCorrectionsProps = { rowId: string | null; enterprise: { id: string; name: string; synthetic?: boolean } | null;
  sessionKey: string; permissions: { view: boolean; manage: boolean; operate: boolean }; api: CatalogCorrectionsApi; enabled?: boolean };
