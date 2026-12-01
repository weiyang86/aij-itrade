import type { TradeVersionDto } from "../trade-documents/types";
import type { TradePdfStoredSource } from "../trade-pdf-import/types";
import type { RecognitionSourceRow } from "../trade-reports/recognition-source";
import type { TradeReportDto, ReportReview, ReportSuggestion } from "../trade-reports/types";

export const PDF_EVIDENCE_SCHEMA = "ai-itrade-trade-pdf-evidence/v1";
export const PDF_EVIDENCE_DISCLAIMER = "合成数据的软件证据包，仅用于核验系统保存的来源与人工修订；不构成法律、贸易合规或真实性证明。";
export type TradePdfEvidenceSelectors = Readonly<{ enterpriseId: string; recordId: string; reportId: string; pdfImportId?: string }>;
export type TradePdfEvidenceSelection = TradePdfEvidenceSelectors & Readonly<{ action: "view" | "export" }>;
/** All values are fetched by the root bridge in ONE original BusinessAccess transaction.
 * Never accept any of these values, checksums, bindings or bytes from an HTTP client.
 * Versions are distinct: PDF/source=1, recognition-reviewed=2, report/manual>=2 is valid.
 */
export type TradePdfEvidenceInput = Readonly<{
  report: Readonly<{ value: TradeReportDto; originalBytes: Uint8Array }>;
  pdf: TradePdfStoredSource;
  recognition: RecognitionSourceRow;
  sourceVersion: TradeVersionDto;
  reviewedVersion: TradeVersionDto;
  manualVersion: TradeVersionDto;
}>;
type Field = ReportReview["fields"][number];
export type TradePdfEvidenceCorrection = Readonly<{ id: string; kind: "added" | "removed" | "changed";
  suggested: Field | null; reviewed: Field | null; saved: Field | null }>;
export type TradePdfEvidencePayload = Readonly<{
  schema: typeof PDF_EVIDENCE_SCHEMA; synthetic: true; disclaimer: typeof PDF_EVIDENCE_DISCLAIMER;
  enterpriseId: string; recordId: string;
  report: Readonly<{ id: string; formatVersion: 2; originalBytesSha256: string }>;
  source: Readonly<{ pdfImportId: string; pdfCreatedAt: string; revision: number; actorMemberId: string; createdAt: string;
    documentType: TradePdfStoredSource["documentType"]; text: string; textChecksum: string; offsetUnit: "UTF-16";
    file: TradePdfStoredSource["file"]; parserVersion: string; pageCount: number; pages: TradePdfStoredSource["pages"] }>;
  recognition: Readonly<{ id: string; runId: string; traceId: string; promptVersion: string; sourceRevision: number;
    reviewedRevision: number; appliesToSelectedRevision: boolean; documentType: ReportSuggestion["documentType"]; summary: string;
    fields: readonly (ReportSuggestion["fields"][number] & { offsetUnit: "UTF-16"; actualPages: readonly number[] })[] }>;
  manual: Readonly<{ selectedVersion: TradeVersionDto; recognitionReviewedVersion: TradeVersionDto;
    review: ReportReview; corrections: readonly TradePdfEvidenceCorrection[] }>;
}>;
export type TradePdfEvidenceBundle = TradePdfEvidencePayload & Readonly<{
  evidenceDigest: Readonly<{ algorithm: "sha256"; canonicalization: "sorted-object-keys/v1"; value: string }>;
}>;
/** Safe manifest omits source text, quotes and manual values. Download repeats all authorization. */
export type TradePdfEvidenceManifest = Readonly<{
  schema: typeof PDF_EVIDENCE_SCHEMA; synthetic: true; disclaimer: typeof PDF_EVIDENCE_DISCLAIMER;
  enterpriseId: string; recordId: string; report: TradePdfEvidencePayload["report"];
  pdfImportId: string; sourceRevision: number; reviewedRevision: number; manualRevision: number;
  pageCount: number; fieldCount: number; correctionCount: number;
  evidenceDigest: TradePdfEvidenceBundle["evidenceDigest"];
  download: Readonly<{ contentType: "application/json"; originalName: string; byteLength: number }>;
}>;
