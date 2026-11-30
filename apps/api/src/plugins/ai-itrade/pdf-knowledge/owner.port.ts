import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { PdfExtraction, PdfFile, PdfImport, PdfImportInput, PdfImportPage, PdfLimits, PdfSource } from "./types";

export const ITRADE_PDF_KNOWLEDGE_OWNER = "ITRADE_PDF_KNOWLEDGE_OWNER";
/** Real request/claims only. Root owns the original Gate, session, membership and manage checks. */
export type PdfOwnerContext = Readonly<{ request: ClientRequest; claims: ClientClaims; enterpriseId: string }>;
export type PdfPrepared = Readonly<{
  kind: "prepared"; input: PdfImportInput;
  projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
  file: PdfFile; bytes: Uint8Array;
  /** Original owner can impose stricter limits; parser always caps at the module hard limits. */
  limits?: Partial<PdfLimits>;
}>;
export type PdfPreparation = PdfPrepared | Readonly<{ kind: "replay"; result: PdfImport }>;
/** Exactly ONE root implementation, no fallback/mock provider.
 * Each method runs the original Gate and knowledge.manage checks with current own-member scope.
 * prepare finishes its transaction before returning trusted checksum-verified FileAsset bytes.
 * commit rechecks the SAME session/claims, enterprise/member, current FileAsset/checksum and
 * knowledge eligibility, then original owner.create + metadata in ONE original Gate transaction.
 * The idempotency key is unique within project/enterprise/workspace/member; its fingerprint
 * binds file/checksum/documentCode/title. Conflict/replay MUST NOT create a second document.
 * list/read/source revalidate original file availability and exact immutable source revision,
 * even on replay/history; deleted/inactive/cross-owner source or membership must reject.
 * source gets content ONLY from the original immutable knowledge version, never metadata.
 */
export interface PdfKnowledgeOwner {
  prepare(context: PdfOwnerContext, input: PdfImportInput): Promise<PdfPreparation>;
  commit(context: PdfOwnerContext, prepared: PdfPrepared, extraction: PdfExtraction): Promise<PdfImport>;
  list(context: PdfOwnerContext, query: { page: number; pageSize: number }): Promise<PdfImportPage>;
  read(context: PdfOwnerContext, id: string): Promise<PdfImport>;
  source(context: PdfOwnerContext, id: string): Promise<PdfSource>;
}
