import type { Prisma } from "@prisma/client";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { MarketingModelContext, MarketingModelResult } from "../model-execution/types";

export const ITRADE_KNOWLEDGE_RUNTIME_OWNER = "ITRADE_KNOWLEDGE_RUNTIME_OWNER";
export const ITRADE_KNOWLEDGE_RUNTIME_MODEL = "ITRADE_KNOWLEDGE_RUNTIME_MODEL";
export const ITRADE_KNOWLEDGE_RUNTIME_ACCESS = "ITRADE_BUSINESS_ACCESS";
export type KnowledgeRuntimeEvent = "question-submit" | "question-read" | "question-refresh" | "question-settle";
export type KnowledgeRuntimeScope = {
  tx: Prisma.TransactionClient; projectId: string; enterpriseId: string; workspaceId: string; memberId: string;
};
/** Structural compatibility with D/D2 only; root supplies their sole real owner. */
export type KnowledgeOwnerContext = KnowledgeRuntimeScope & {
  claims: ClientClaims; correlationId?: string; visibility: "own";
};
export interface KnowledgeRuntimeAccess {
  run<T>(request: ClientRequest, action: "view" | "operate", selection: {
    enterpriseId: string; kind: "enterprise-knowledge"; event: `enterprise-knowledge.${KnowledgeRuntimeEvent}`;
  }, operation: (scope: KnowledgeRuntimeScope) => Promise<T>): Promise<T>;
}
export type KnowledgeEvidence = Readonly<{
  documentId: string; documentCode: string; title: string; excerpt: string; evidenceCoverage: number;
  updatedAt: string; locations: readonly Readonly<{ start: number; end: number; text: string }>[];
}>;
export type KnowledgeSearch = Readonly<{
  result: "EVIDENCE_FOUND" | "REFUSED"; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  evidenceCoverage: number; citations: readonly KnowledgeEvidence[];
}>;
export type KnowledgeQuestion = Readonly<{
  id: string; status: "queued" | "running" | "answered" | "refused" | "failed";
  answer: string | null; citations: readonly KnowledgeEvidence[]; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  failureCode: string | null; idempotentReplay: boolean; createdAt: string; updatedAt: string;
}>;
export type PreparedKnowledgeQuestion = Readonly<{
  questionId: string; query: string; evidence: KnowledgeSearch;
  sources: readonly Readonly<{ documentId: string; revision: number; updatedAt: string }>[];
  aiRunId: string | null; runtimeJobId: string | null; promptVersion: string | null;
}>;
export type BindKnowledgeRun = { runId: string; jobId: string; promptVersion: string };
export type SettleKnowledgeQuestion = {
  runId: string; traceId: string; status: "answered" | "failed"; answer?: string; failureCode?: string;
};
export interface KnowledgeRuntimeOwner {
  submitUnifiedQuestion?(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string; publications: import("../../aij-ai/knowledge-application").KnowledgePublishedSource[] }): Promise<KnowledgeQuestion>;
  submitIndexedQuestion?(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string; source: import("../../aij-ai/knowledge-application").KnowledgeIndexedSource }): Promise<KnowledgeQuestion>;
  submitQuestion(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string }): Promise<KnowledgeQuestion>;
  submitSelectedQuestion?(context: KnowledgeOwnerContext, input: { query: string; idempotencyKey: string; documentId: string; revision: number }): Promise<KnowledgeQuestion>;
  readQuestion(context: KnowledgeOwnerContext, id: string): Promise<KnowledgeQuestion>;
  prepareQuestion(context: KnowledgeOwnerContext, id: string): Promise<PreparedKnowledgeQuestion>;
  bindRun(context: KnowledgeOwnerContext, id: string, input: BindKnowledgeRun): Promise<KnowledgeQuestion>;
  settleQuestion(context: KnowledgeOwnerContext, id: string, input: SettleKnowledgeQuestion): Promise<KnowledgeQuestion>;
}
export type KnowledgeModelInput = Readonly<{
  idempotencyKey: string; input: Readonly<{ questionText: string; evidenceJson: string }>;
}>;
export type KnowledgeModelResult = MarketingModelResult & { jobId: string };
export interface KnowledgeRuntimeModel {
  submit(context: MarketingModelContext, input: KnowledgeModelInput): Promise<KnowledgeModelResult>;
  /** expected is freshly projected from the authorized owner, never from the client. */
  read(context: MarketingModelContext, runId: string, expected: KnowledgeModelInput): Promise<KnowledgeModelResult>;
}
/** Optional pending-run explanation; accepted content always comes from the question owner. */
export type KnowledgeRuntimeQuestion = KnowledgeQuestion & {
  runtime?: Pick<KnowledgeModelResult, "runId" | "status" | "promptVersion" | "traceId" | "errorCode" | "usage">;
};
