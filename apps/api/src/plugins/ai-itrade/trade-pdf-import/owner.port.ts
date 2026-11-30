import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { PdfFile } from "../pdf-knowledge/types";
import type { TradePdfCreateInput, TradePdfExtraction, TradePdfLimits, TradePdfPreviewInput, TradePdfStoredPage, TradePdfStoredSource } from "./types";

export const ITRADE_TRADE_PDF_OWNER = "ITRADE_TRADE_PDF_OWNER";
export type TradePdfPrepared = Readonly<{
  input: TradePdfPreviewInput | TradePdfCreateInput;
  identity: Readonly<{ claims: ClientClaims; projectId: string; enterpriseId: string; workspaceId: string; memberId: string; synthetic: boolean }>;
  file: PdfFile; bytes: Uint8Array; limits: TradePdfLimits;
}>;
/** Sole root owner implementation. No fallback provider and no independent body/file store.
 * prepare: original current BusinessAccess view (preview)/operate (create), independent file attach
 * qualification and original bytes; end the transaction before returning immutable trusted data.
 * commit: reauthorize live identity/member/enterprise/file and reread checksum under the SAME original
 * BusinessAccess transaction as trade.createInTransaction + metadata + audit. Never call trade.create
 * with a nested transaction. Save draft={documentType,text:extraction.content,fields:[]}, sourceMode=file,
 * fileAssetId=prepared.file.id, step=1. No Knowledge side effect. Audit failure rolls everything back.
 * Scope idempotency to project/enterprise/workspace/member/key; bind file/checksum/documentType.
 * Identical key returns the original sourceRevision with idempotentReplay=true, changed input is 409.
 * list/read/source AND replay recheck current BusinessAccess + independent FileAsset qualification;
 * fetch exact original immutable trade version and immutable contentChecksum, never latest draft.text.
 * Reject deleted/inactive/cross-owner files before returning any filename, ranges or source content.
 * Late parser completion cannot bypass revoked rights. IDs remain the original stable IDs.
 */
export interface TradePdfOwner {
  prepare(request: ClientRequest, input: TradePdfPreviewInput | TradePdfCreateInput): Promise<TradePdfPrepared>;
  commit(request: ClientRequest, prepared: TradePdfPrepared, extraction: TradePdfExtraction): Promise<TradePdfStoredSource>;
  list(request: ClientRequest, query: { enterpriseId: string; page: number; pageSize: number }): Promise<TradePdfStoredPage>;
  read(request: ClientRequest, id: string, query: { enterpriseId: string }): Promise<TradePdfStoredSource>;
  source(request: ClientRequest, id: string, query: { enterpriseId: string }): Promise<TradePdfStoredSource>;
}
