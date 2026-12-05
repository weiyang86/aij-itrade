import type { SavedTradeDocument } from "./documents-types";

export type RecognitionDocumentType = "contract" | "invoice" | "packing-list" | "customs" | "other";
export type RecognitionField = { id: string; label: string; value: string; quote: string; occurrence: number; start: number; end: number };
export type RecognitionReview = { documentType: RecognitionDocumentType; summary: string; fields: { id: string; label: string; value: string }[] };
export type RecognitionSuggestion = Omit<RecognitionReview, "fields"> & { fields: RecognitionField[] };
export type RecognitionSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; sourceIsCurrent: boolean;
  requestedByCurrentMember: boolean; runId: string | null; status: "queued" | "running" | "succeeded" | "failed" | "unknown" | null;
  promptVersion: "itrade-trade-recognition/v1" | "itrade-trade-recognition/v2"; parseErrorCode: "RECOGNITION_OUTPUT_INVALID" | null;
  reviewedRevision: number | null; createdAt: string; updatedAt: string;
};
export type RecognitionDetail = { recognition: RecognitionSummary; suggestion: RecognitionSuggestion | null;
  review: RecognitionReview | null; reviewerMemberId: string | null; traceId?: string; modelCode?: string; providerCode?: string };
export type RecognitionPage = { items: RecognitionSummary[]; total: number; page: number; pageSize: number };
export interface TradeRecognitionApi {
  list(enterpriseId: string, recordId: string, page: number, signal?: AbortSignal): Promise<RecognitionPage>;
  detail(enterpriseId: string, recordId: string, id: string, signal?: AbortSignal): Promise<RecognitionDetail>;
  submit(recordId: string, input: { enterpriseId: string; expectedRevision: number; idempotencyKey: string }, signal?: AbortSignal): Promise<RecognitionDetail>;
  refresh(enterpriseId: string, recordId: string, id: string, signal?: AbortSignal): Promise<RecognitionDetail>;
  review(recordId: string, id: string, input: { enterpriseId: string; expectedRevision: number; review: RecognitionReview }, signal?: AbortSignal): Promise<RecognitionDetail & { document: SavedTradeDocument }>;
}
export type TradeRecognitionPort = { api: TradeRecognitionApi; executeAllowed: boolean; readRunAllowed: boolean };
