import type { CatalogSource } from "../industry-catalog/types";

export type CorrectionAttempt = Readonly<{
  id: string; attemptNumber: number; inputDigest: string; status: "imported" | "duplicate" | "failed";
  documentId: string | null; revision: number | null; checksum: string | null;
  errorCode: "INVALID_DOCUMENT_FIELDS" | null; createdAt: string;
}>;
export type CorrectionDetail = Readonly<{
  row: { rowId: string; batchId: string; rowNumber: number; inputDigest: string; originalStatus: "invalid"; errorCode: "INVALID_DOCUMENT_FIELDS" };
  originalInputAvailable: false; maxAttempts: 3; resolved: boolean; attempts: readonly CorrectionAttempt[];
}>;
export type CorrectionResult = CorrectionDetail & { idempotentReplay: boolean };
export type CorrectionSource = CatalogSource & { attemptId: string };
export type CorrectionInput = { enterpriseId: string; idempotencyKey: string; expectedAttempt: number; documentCode: string; title: string; content: string };
