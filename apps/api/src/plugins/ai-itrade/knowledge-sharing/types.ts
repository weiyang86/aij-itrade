/** Frozen B13 wire contract. All dates are ISO UTC; IDs of original documents are cuid, business IDs UUID. */
export type SharingPage<T> = { items: T[]; total: number; page: number; pageSize: number };
export type SharingSourceMetadata = {
  documentId: string; documentCode: string; title: string; sourceRevision: number; sourceDigest: string;
  authorMemberId: string; savedAt: string;
};
export type SharingLocation = { start: number; end: number; text: string };
export type SharingSource = SharingSourceMetadata & { content: string };
export type SharingDecision = {
  decision: "approve" | "return"; reason: string; reviewerMemberId: string; decidedAt: string;
};
export type SharingPublication = {
  id: string; requestId: string; documentId: string; sourceRevision: number; sourceDigest: string;
  status: "published" | "withdrawn"; current: boolean; revision: number;
  publishedByMemberId: string; publishedAt: string; withdrawnByMemberId: string | null;
  withdrawnAt: string | null; withdrawalReason: string | null;
};
export type SharingRequest = {
  id: string; enterpriseId: string; documentId: string; sourceRevision: number; sourceDigest: string;
  purpose: string; scope: "enterprise"; authorMemberId: string; applicantMemberId: string;
  status: "pending" | "approved" | "returned"; revision: number; createdAt: string;
  decision: SharingDecision | null; publication: SharingPublication | null; source: SharingSourceMetadata;
};
export type SharingRequestDetail = Omit<SharingRequest, "source"> & { source: SharingSource };
export type SharingPublishedItem = SharingPublication & { enterpriseId: string; purpose: string; source: SharingSourceMetadata };
export type SharingCitation = SharingSourceMetadata & {
  publicationId: string; requestId: string; excerpt: string; evidenceCoverage: number; locations: SharingLocation[];
};
/** Lexical evidence only. No answer, Job, Run or vector-index claim. */
export type SharingSearch = {
  result: "EVIDENCE_FOUND" | "REFUSED"; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  evidenceCoverage: number; citations: SharingCitation[];
};
export type SharingPublishedSource = SharingSource & {
  publicationId: string; requestId: string; excerpt: string; locations: SharingLocation[]; sourceState: "PUBLISHED_VERSION";
};
export type SharingApplyInput = { enterpriseId: string; documentId: string; sourceRevision: number; purpose: string; idempotencyKey: string };
export type SharingDecisionInput = { enterpriseId: string; expectedRevision: number; decision: "approve" | "return"; reason: string };
export type SharingPublishInput = { enterpriseId: string; expectedRevision: number; idempotencyKey: string };
export type SharingWithdrawInput = SharingPublishInput & { reason: string };
