import type { ReactNode } from "react";

/** Structural copy of B13 A's frozen types.ts (2026-11-30); no server runtime imports. */
export type SharingPage<T> = { items: T[]; total: number; page: number; pageSize: number };
export type SharingSourceMetadata = {
  documentId: string; documentCode: string; title: string; sourceRevision: number; sourceDigest: string;
  authorMemberId: string; savedAt: string;
};
export type SharingLocation = { start: number; end: number; text: string };
export type SharingSource = SharingSourceMetadata & { content: string };
export type SharingDecision = { decision: "approve" | "return"; reason: string; reviewerMemberId: string; decidedAt: string };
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
export interface KnowledgeSharingApi {
  sources(enterpriseId: string, page: number, signal?: AbortSignal): Promise<SharingPage<SharingSourceMetadata>>;
  requests(enterpriseId: string, queue: "mine" | "review", page: number, signal?: AbortSignal): Promise<SharingPage<SharingRequest>>;
  apply(input: SharingApplyInput, signal?: AbortSignal): Promise<SharingRequestDetail>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<SharingRequestDetail>;
  decide(id: string, input: SharingDecisionInput, signal?: AbortSignal): Promise<SharingRequestDetail>;
  publish(id: string, input: SharingPublishInput, signal?: AbortSignal): Promise<SharingRequestDetail>;
  withdraw(id: string, input: SharingWithdrawInput, signal?: AbortSignal): Promise<SharingRequestDetail>;
  published(enterpriseId: string, page: number, signal?: AbortSignal): Promise<SharingPage<SharingPublishedItem>>;
  query(enterpriseId: string, query: string, signal?: AbortSignal): Promise<SharingSearch>;
  source(enterpriseId: string, publicationId: string, query: string, signal?: AbortSignal): Promise<SharingPublishedSource>;
}
export type KnowledgeSharingProps = Readonly<{
  /** Null means unconnected; all actions remain disabled. Original SDK unwraps the success envelope. */
  api: KnowledgeSharingApi | null;
  enterprise: { id: string; name: string; synthetic?: boolean } | null;
  /** Opaque lifecycle key, never a credential. Change on live identity/session changes. */
  sessionKey: string;
  memberId: string;
  permissions: { view: boolean; operate: boolean; manage: boolean; query: boolean; review: boolean; publish: boolean };
  renderSections?: (sections: { published?: ReactNode; review: ReactNode }) => ReactNode;
  onAskPublication?: (publication: SharingPublishedItem) => void;
}>;
