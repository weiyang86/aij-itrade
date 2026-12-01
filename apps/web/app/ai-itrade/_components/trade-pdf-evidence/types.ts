export const EVIDENCE_SCHEMA = "ai-itrade-trade-pdf-evidence/v1";
export type EvidenceSelectors = Readonly<{ enterpriseId: string; recordId: string; reportId: string; pdfImportId?: string }>;
export type EvidenceManifest = Readonly<{
  schema: typeof EVIDENCE_SCHEMA; synthetic: true; disclaimer: string; enterpriseId: string; recordId: string;
  report: Readonly<{ id: string; formatVersion: 2; originalBytesSha256: string }>;
  pdfImportId: string; sourceRevision: number; reviewedRevision: number; manualRevision: number;
  pageCount: number; fieldCount: number; correctionCount: number;
  evidenceDigest: Readonly<{ algorithm: "sha256"; canonicalization: "sorted-object-keys/v1"; value: string }>;
  download: Readonly<{ contentType: "application/json"; originalName: string; byteLength: number }>;
}>;
export type EvidenceDownload = Readonly<{ blob: Blob; originalName: string; digest: string }>;
export interface TradePdfEvidenceApi {
  read(selectors: EvidenceSelectors, signal?: AbortSignal): Promise<EvidenceManifest>;
  download(selectors: EvidenceSelectors, signal?: AbortSignal): Promise<EvidenceDownload>;
  /** Consumes ORIGINAL SideEffectFence receipt immediately before the host's original sink. */
  deliver(file: EvidenceDownload): void;
}
export type TradePdfEvidenceProps = EvidenceSelectors & Readonly<{
  identityKey: string; api?: TradePdfEvidenceApi; permissions: { view: boolean; export: boolean }; unsupportedMessage?: string;
}>;
