import type { Prisma } from "@prisma/client";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { ClientUploadFile } from "../../../files/client-files.dto";
import type { KnowledgeDocument, KnowledgeDocumentInput, KnowledgeDocumentPatch, KnowledgePage, KnowledgeQuestion, KnowledgeQuestionSummary, KnowledgeSearch, KnowledgeSource } from "./types";

export const ITRADE_ENTERPRISE_KNOWLEDGE_OWNER = "ITRADE_ENTERPRISE_KNOWLEDGE_OWNER";
export const ITRADE_KNOWLEDGE_ACCESS = "ITRADE_BUSINESS_ACCESS";
export type KnowledgeEvent = "list" | "create" | "import" | "read" | "update" | "query" | "source"
  | "question-submit" | "question-list" | "question-read" | "citation" | "versions" | "version-read";
export type KnowledgeScope = {
  tx: Prisma.TransactionClient; projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
};
/** Root extends the EXISTING BusinessAccess fixed vocabulary; no second Gate. */
export interface EnterpriseKnowledgeAccess {
  run<T>(request: ClientRequest, action: "view" | "operate", selection: {
    enterpriseId: string; kind: "enterprise-knowledge"; event: `enterprise-knowledge.${KnowledgeEvent}`;
  }, operation: (scope: KnowledgeScope) => Promise<T>): Promise<T>;
}
export type KnowledgeOwnerContext = KnowledgeScope & {
  claims: ClientClaims; correlationId?: string;
  /** Until an explicit sharing contract exists, even enterprise admins see only their own documents/questions. */
  visibility: "own";
};
export type KnowledgeList = { page: number; pageSize: number; status: "active" | "inactive" | "all" };
/** Original AiKnowledgeService implements/bridges these methods in root-owned code.
 * ALL methods use context.tx, assert live session + original knowledge.manage/query
 * + aij-ai plugin/project lifecycle,
 * and filter workspace AND author. They MUST NOT call public methods opening nested
 * transactions. The original owner retains documents, jobs, answers, costs and audit.
 */
export interface EnterpriseKnowledgeOwner {
  list(context: KnowledgeOwnerContext, query: KnowledgeList): Promise<KnowledgePage<KnowledgeDocument>>;
  create(context: KnowledgeOwnerContext, input: KnowledgeDocumentInput): Promise<KnowledgeDocument>;
  importFile(context: KnowledgeOwnerContext, input: { documentCode: string; title: string }, file: ClientUploadFile): Promise<KnowledgeDocument>;
  read(context: KnowledgeOwnerContext, documentId: string): Promise<KnowledgeDocument>;
  update(context: KnowledgeOwnerContext, documentId: string, input: KnowledgeDocumentPatch): Promise<KnowledgeDocument>;
  query(context: KnowledgeOwnerContext, query: string): Promise<KnowledgeSearch>;
  /** Re-read current active source/version under lock; never return a stale cached source. */
  source(context: KnowledgeOwnerContext, documentId: string, expectedUpdatedAt: string, query: string): Promise<KnowledgeSource>;
  /** Enqueue the ORIGINAL Job only; no model or external IO in context.tx. */
  submitQuestion(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string }): Promise<KnowledgeQuestion>;
  listQuestions(context: KnowledgeOwnerContext, query: { page: number; pageSize: number }): Promise<KnowledgePage<KnowledgeQuestionSummary>>;
  readQuestion(context: KnowledgeOwnerContext, questionId: string): Promise<KnowledgeQuestion>;
  citation(context: KnowledgeOwnerContext, questionId: string, documentId: string): Promise<KnowledgeSource>;
}
