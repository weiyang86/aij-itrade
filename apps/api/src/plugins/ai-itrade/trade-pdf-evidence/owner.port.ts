import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { TradePdfEvidenceInput, TradePdfEvidenceSelection } from "./types";

export const ITRADE_TRADE_PDF_EVIDENCE_OWNER = "ITRADE_TRADE_PDF_EVIDENCE_OWNER";
/** Root-only composition port; no independent authorization, audit, file or model owner.
 * run opens exactly ONE original BusinessAccess transaction, selecting the original record
 * with action=view/export and fixed trade-document.pdf-evidence-read/export respectively.
 * Call original same-tx report/PDF/recognition/version readers, never public transaction-owning
 * read/export/source services. Resolve the unique PDF matching record + recognition source
 * revision; a supplied pdfImportId must match that same row, and ambiguity fails closed.
 * Validate original recognition Run/Trace/prompt/workspace/member/source bindings with the
 * original recognition-source SQL contract (including failed/missing rows, no fallback).
 * Independently requalify the CURRENT original own active FileAsset BEFORE and AFTER byte
 * read and check checksum/size; do not borrow the uploader's identity for assigned records.
 * Original report bytes are exactly the original export serializer's unmodified UTF8 bytes.
 * operation executes before original success audit/commit; return only AFTER commit.
 * Any denial, file change, operation error or audit failure rejects with no payload/bytes.
 */
export interface TradePdfEvidenceOwner {
  run<T>(request: ClientRequest, selectors: TradePdfEvidenceSelection,
    operation: (input: TradePdfEvidenceInput) => Promise<T>): Promise<T>;
}
