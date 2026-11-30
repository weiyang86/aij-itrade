import type { Prisma } from "@prisma/client";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { SharingDecision, SharingPage, SharingPublication, SharingSource } from "./types";

export const ITRADE_KNOWLEDGE_SHARING_ACCESS = "ITRADE_KNOWLEDGE_SHARING_ACCESS";
export const ITRADE_ORIGINAL_KNOWLEDGE_SOURCE = "ITRADE_ORIGINAL_KNOWLEDGE_SOURCE";
export const ITRADE_KNOWLEDGE_SHARING_REPOSITORY = "ITRADE_KNOWLEDGE_SHARING_REPOSITORY";
export const SHARING_PERMISSION = Object.freeze({
  manage: "workspace.knowledge.manage", query: "workspace.knowledge.query",
  review: "plugin.ai-itrade.knowledge-sharing.review", publish: "plugin.ai-itrade.knowledge-sharing.publish",
  operate: "plugin.ai-itrade.enterprise.operate",
});
export type SharingEvent = "sources" | "apply" | "mine" | "review" | "read" | "decision" | "publish" | "withdraw" | "published" | "query" | "source";
export type SharingScope = {
  tx: Prisma.TransactionClient; projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
  /** Original Gate resolves live explicit grants, never a role-name inference. */
  permissions: readonly string[];
};
export type SharingContext = SharingScope & { claims: ClientClaims; correlationId?: string; event: SharingEvent };
export type SharingSelection = {
  enterpriseId: string; kind: "enterprise-knowledge"; event: `enterprise-knowledge.sharing-${SharingEvent}`;
  documentId?: string; requestId?: string; publicationId?: string;
};
/** ROOT ADAPTER REQUIRED: extend the existing Gate; do not implement a second auth/tx/audit owner.
 * Live ClientMember session, project/plugin lifecycles, enterprise/Workspace membership and explicit permissions
 * are checked before AND after callback and before commit. Review queue/read/decision require operate+review;
 * publish/withdraw require operate+publish+original manage. Query/source require original query only.
 * Resolve immutable request/publication binding without locks, then lock original enterprise/members/source
 * before callback's metadata locks; stable sorted order. Original success AuditLog shares tx; any failure rolls back.
 * Reject missing owners. Never impersonate the author, widen visibility, or create a synthetic ScopedRecord.
 */
export interface KnowledgeSharingAccessPort {
  run<T>(request: ClientRequest, action: "view" | "operate", selection: SharingSelection,
    operation: (scope: SharingScope) => Promise<T>): Promise<T>;
}
export type SharingRequestRecord = {
  id: string; projectId: string; enterpriseId: string; workspaceId: string; documentId: string;
  sourceRevision: number; sourceDigest: string; purpose: string; authorMemberId: string; applicantMemberId: string;
  status: "pending" | "approved" | "returned"; revision: number; createdAt: string;
  decision: SharingDecision | null; applyKey: string; applyFingerprint: string;
};
export type SharingPublicationRecord = SharingPublication & { projectId: string; enterpriseId: string; workspaceId: string };
export type SourceReference = Pick<SharingRequestRecord, "documentId" | "sourceRevision" | "sourceDigest" | "authorMemberId">;
export type SourceAuthority =
  | { kind: "request"; request: SharingRequestRecord; purpose: "manage" | "review" | "publish" | "withdraw" }
  | { kind: "publication"; request: SharingRequestRecord; publication: SharingPublicationRecord };
/** ROOT ORIGINAL-OWNER ADAPTER REQUIRED. Every method runs IN context.tx with the SAME real actor claims,
 * project/enterprise/Workspace/permission context. No public method that opens another transaction.
 * listManageable: original manage AND own active/not-deleted current saved versions, metadata only.
 * readCurrentForApply: original manage/own, current revision equality, current active/not-deleted and exact immutable version.
 * readVersion: revalidate full original binding and current active/not-deleted status; immutable approved v1 stays readable
 * when current private draft becomes v2. Request review admission is explicit operate+review and non-author/non-applicant;
 * publication admission is the live current published pointer + approved request, checked in this same tx.
 * All source reads lock original source BEFORE metadata. Never visibility=all or borrowed author claims.
 * Admission reads of metadata before service.documentLock must NOT retain metadata row locks; the service rechecks
 * the pointer after its document advisory lock. Holding an earlier FOR SHARE row lock can deadlock an UPDATE upgrade.
 * Return SHA256(UTF8 content) digest, title/body/timestamp from original immutable version; don't persist the body here.
 */
export interface OriginalKnowledgeSourcePort {
  listManageable(context: SharingContext, page: { page: number; pageSize: number }): Promise<SharingPage<Omit<SharingSource, "content">>>;
  readCurrentForApply(context: SharingContext, input: { documentId: string; sourceRevision: number }): Promise<SharingSource>;
  readVersion(context: SharingContext, reference: SourceReference, authority: SourceAuthority): Promise<SharingSource>;
}
export type SharingOperation = { requestId: string; actorMemberId: string; kind: "publish" | "withdraw"; key: string; fingerprint: string };
/** Business metadata only, using scope.tx exclusively. SQL adapter included; no memory production fallback.
 * idempotencyLock (mutations with keys) then documentLock serialize transitions AFTER original source lock;
 * request/publication rows follow those locks. Read-only key replay takes only documentLock after source validation.
 * insertRequest uses ON CONFLICT DO NOTHING then SELECT, never recovery SQL after an aborted transaction.
 */
export interface KnowledgeSharingRepository {
  idempotencyLock(scope: SharingScope, kind: "apply" | "publish" | "withdraw", key: string): Promise<void>;
  documentLock(scope: SharingScope, documentId: string): Promise<void>;
  request(scope: SharingScope, id: string, lock?: boolean): Promise<SharingRequestRecord | null>;
  requestByKey(scope: SharingScope, key: string): Promise<SharingRequestRecord | null>;
  insertRequest(scope: SharingScope, row: SharingRequestRecord): Promise<SharingRequestRecord>;
  requests(scope: SharingScope, query: { queue: "mine" | "review"; page: number; pageSize: number }): Promise<SharingPage<SharingRequestRecord>>;
  decide(scope: SharingScope, row: SharingRequestRecord, decision: SharingDecision): Promise<boolean>;
  publicationForRequest(scope: SharingScope, requestId: string): Promise<SharingPublicationRecord | null>;
  publication(scope: SharingScope, id: string): Promise<SharingPublicationRecord | null>;
  /** SQL filters approved/current/published and original source active+not deleted+scope BEFORE optional limit; stable document ID order.
   * Query uses 501 metadata references as an overflow sentinel, reads at most 500 bodies. No private-document pre-limit. */
  published(scope: SharingScope, limit?: number): Promise<SharingPublicationRecord[]>;
  operation(scope: SharingScope, kind: SharingOperation["kind"], key: string): Promise<SharingOperation | null>;
  publish(scope: SharingScope, row: SharingRequestRecord, publication: SharingPublicationRecord, operation: SharingOperation): Promise<boolean>;
  withdraw(scope: SharingScope, row: SharingRequestRecord, publication: SharingPublicationRecord, reason: string, operation: SharingOperation): Promise<boolean>;
}
