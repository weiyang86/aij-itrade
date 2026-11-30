import type { TradeDraft } from "../trade-documents/types";
import type { PdfExtraction, PdfFile, PdfLimits, PdfPageRange } from "../pdf-knowledge/types";

export type TradePdfDocumentType = TradeDraft["documentType"];
export type TradePdfPreviewInput = Readonly<{ enterpriseId: string; fileAssetId: string; documentType: TradePdfDocumentType }>;
export type TradePdfCreateInput = TradePdfPreviewInput & Readonly<{ expectedChecksum: string; idempotencyKey: string }>;
export type TradePdfPreview = PdfExtraction & Readonly<{ file: PdfFile; documentType: TradePdfDocumentType }>;
export type TradePdfSummary = Readonly<{
  id: string; recordId: string; enterpriseId: string; sourceRevision: number; documentType: TradePdfDocumentType;
  file: PdfFile; parserVersion: string; pageCount: number; pages: readonly PdfPageRange[];
  createdAt: string; synthetic: boolean; idempotentReplay: boolean;
}>;
export type TradePdfDetail = TradePdfSummary & Readonly<{ content: string }>;
/** Internal only: content MUST come from the exact original trade version named by sourceRevision.
 * contentChecksum is immutable metadata, never recomputed from a newer draft by the adapter. */
export type TradePdfStoredSource = TradePdfDetail & Readonly<{ contentChecksum: string }>;
export type TradePdfPage = Readonly<{ items: readonly TradePdfSummary[]; total: number; page: number; pageSize: number }>;
export type TradePdfStoredPage = Omit<TradePdfPage, "items"> & Readonly<{ items: readonly TradePdfStoredSource[] }>;
export type TradePdfExtraction = PdfExtraction & Readonly<{ contentChecksum: string }>;
export type TradePdfLimits = Partial<PdfLimits>;
