import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { SharedKnowledgeExport, SharedKnowledgeOriginal, SharedKnowledgeQuestion, SharedKnowledgeSource, SharedKnowledgeSummary, SharingPage } from "./types";

export const ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER = "ITRADE_SHARED_KNOWLEDGE_QUESTIONS_OWNER";
export type SharedKnowledgeOwnerContext = Readonly<{
  request: ClientRequest; claims: ClientClaims; enterpriseId: string; visibility: "own"; correlationId?: string;
}>;
export type SharedKnowledgePageInput = Readonly<{ page: number; pageSize: number }>;
export type SharedKnowledgeSubmit = Readonly<{ publicationId: string; question: string; idempotencyKey: string }>;
/** REQUIRED root adapter to ORIGINAL knowledge owner + B13 publication owner. NO fallback provider.
 * All operations enter the original Gate with live session/member/project/enterprise/workspace and query permission.
 * Submit additionally requires original model execute/read + business operate; export requires original export.
 * Resolve publicationId SERVER-SIDE to approved/current/published binding, exact immutable version and digest.
 * Reject replaced/withdrawn publications, inactive/deleted sources, revoked membership/permissions, expired questions.
 * A newer private draft must NOT invalidate the still-current published immutable version.
 * Original question/answer and seven-day retention remain authoritative; filter questions to the actual actor.
 * Never impersonate author, use visibility=all, share answers enterprise-wide or trust client body/role/scope.
 * Three-phase original runtime: authorize/prepare -> network OUTSIDE transaction -> authorize/bind/settle.
 * Recheck publication AND original source before execution and commit; preserve original failed/unknown charges.
 * Original idempotency binds publication + exact version/digest + normalized question (mismatch 409).
 * Generic original question/source/export routes MUST enforce the same trusted binding; this port cannot secure them.
 * Every read/source/export reauthorizes. GET never starts a model run. Original Run/Trace/audit/ledger are unique.
 */
export interface SharedKnowledgeQuestionsOwner {
  listSources(context: SharedKnowledgeOwnerContext, input: SharedKnowledgePageInput): Promise<SharingPage<SharedKnowledgeSource>>;
  submit(context: SharedKnowledgeOwnerContext, input: SharedKnowledgeSubmit): Promise<SharedKnowledgeQuestion>;
  listQuestions(context: SharedKnowledgeOwnerContext, input: SharedKnowledgePageInput): Promise<SharingPage<SharedKnowledgeSummary>>;
  readQuestion(context: SharedKnowledgeOwnerContext, id: string): Promise<SharedKnowledgeQuestion>;
  source(context: SharedKnowledgeOwnerContext, id: string): Promise<SharedKnowledgeOriginal>;
  exportQuestion(context: SharedKnowledgeOwnerContext, id: string): Promise<SharedKnowledgeExport>;
}
