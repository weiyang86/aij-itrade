import type { TradeDraft, TradeStep } from "./types";
import type { TradeReportsPort } from "./reports-types";
import type { TradeRecognitionPort } from "./recognition-types";
import type { TradeAnalysisPort } from "./trade-analysis/types";

export type ManualTradeDraft = Omit<TradeDraft, "fields"> & {
  fields: readonly { id: string; label: string; value: string; provenance: "manual" }[];
};
export type TradeFileDescriptor = { id: string; originalName: string; mimeType: string; size: number; status: string };
export type TradeUploadProgress = { loaded: number; total: number | null };
export type TradeUploadAttempt = {
  fileName: string; fileSize: number;
  phase: "preparing" | "uploading" | "uploaded" | "failed" | "cancelled";
};
export type TradeUpload = (file: File, onProgress?: (progress: TradeUploadProgress) => void, signal?: AbortSignal) => Promise<TradeFileDescriptor>;
export type SavedTradeDocument = {
  id: string; enterpriseId: string; ownerMemberId: string; revision: number; sourceMode: "text" | "file";
  file: TradeFileDescriptor | null; draft: ManualTradeDraft; step: TradeStep; createdAt: string; updatedAt: string; synthetic: boolean;
};
export type SavedTradeVersion = { revision: number; draft: ManualTradeDraft; step: TradeStep; actorMemberId: string; createdAt: string };
export type TradeDocumentsPage = { items: SavedTradeDocument[]; total: number; page: number; pageSize: number };
export type CreateTradeDocumentInput = { enterpriseId: string; sourceMode: "text" | "file"; fileAssetId?: string; draft: ManualTradeDraft; step: TradeStep };
export type UpdateTradeDocumentInput = { enterpriseId: string; expectedRevision: number; draft: ManualTradeDraft; step: TradeStep };
export type TradeFileDownload = { blob: Blob; originalName: string };
/** Retrieval returns data only; the session/host fence controls browser side effects. */
export interface TradeDocumentsApi {
  list(enterpriseId: string, page: number, pageSize: number): Promise<TradeDocumentsPage>;
  create(input: CreateTradeDocumentInput): Promise<SavedTradeDocument>;
  read(enterpriseId: string, id: string): Promise<SavedTradeDocument>;
  update(id: string, input: UpdateTradeDocumentInput): Promise<SavedTradeDocument>;
  delete?(id: string, input: { enterpriseId: string; expectedRevision: number }): Promise<{ id: string; enterpriseId: string; revision: number; status: "archived" }>;
  versions(enterpriseId: string, id: string): Promise<SavedTradeVersion[]>;
  download(enterpriseId: string, id: string): Promise<TradeFileDownload>;
}
export interface TradeDocumentsPanelProps {
  /** Selected from the server-authorized enterprise context; never a free text tenant claim. */
  enterprise: { id: string; name: string };
  api: TradeDocumentsApi;
  upload?: TradeUpload;
  onDownload?: (file: TradeFileDownload) => void;
  reports?: TradeReportsPort;
  recognition?: TradeRecognitionPort;
  analysis?: TradeAnalysisPort;
  initialRecordId?: string;
  /** Opens the original PDF import host. This callback must not upload, parse or create a record. */
  onOpenPdfImport?: () => void;
  /** Reuses the original PDF owner for an already uploaded, currently authorized file. */
  pdfImport?: import("../trade-pdf-import/types").TradePdfImportApi;
  permissions: { view: boolean; operate: boolean; export: boolean };
  /** Host changes this on login/account changes to clear the previous session's in-memory drafts. */
  sessionKey: string;
}
