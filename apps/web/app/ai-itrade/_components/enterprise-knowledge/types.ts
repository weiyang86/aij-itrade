import type { KnowledgeDocument, KnowledgeDocumentInput, KnowledgeDocumentPatch } from "../../../components/client-knowledge-api";
import type { KnowledgeCitation, KnowledgeQuestion as OriginalQuestion } from "../../../components/client-knowledge-questions";
export type { KnowledgeDocument, KnowledgeDocumentInput, KnowledgeDocumentPatch };

export type KnowledgePage<T> = Readonly<{ items: readonly T[]; total: number; page: number; pageSize: number }>;
export type SourceLocation = Readonly<{ start: number; end: number; text: string }>;
export type KnowledgeEvidence = KnowledgeCitation & Readonly<{ updatedAt: string; locations: readonly SourceLocation[] }>;
export type KnowledgeSearch = Readonly<{
  result: "EVIDENCE_FOUND" | "REFUSED"; refusalCode: "INSUFFICIENT_EVIDENCE" | null;
  evidenceCoverage: number; citations: readonly KnowledgeEvidence[];
}>;
export type KnowledgeSource = Readonly<{
  documentId: string; documentCode: string; title: string; content: string; excerpt: string;
  updatedAt: string; checksum: string; sourceState: "CURRENT";
  locations: readonly SourceLocation[]; questionId?: string;
}>;
export type KnowledgeQuestion = Omit<OriginalQuestion, "citations"> & { citations: readonly KnowledgeEvidence[] };
export type KnowledgeQuestionSummary = Pick<KnowledgeQuestion, "id" | "status" | "createdAt" | "updatedAt"> & { query: string };
export type KnowledgeDocumentVersion = Readonly<{ documentId: string; revision: number; title: string; content: string; status: "active" | "inactive";
  sourceFilename: string | null; sourceChecksum: string | null; actorMemberId: string; createdAt: string }>;
export interface EnterpriseKnowledgeApi {
  versions?(enterpriseId: string, id: string, page: number, signal?: AbortSignal): Promise<KnowledgePage<KnowledgeDocumentVersion>>;
  version?(enterpriseId: string, id: string, revision: number, signal?: AbortSignal): Promise<KnowledgeDocumentVersion>;
  list(enterpriseId: string, page: number, status: "active" | "inactive" | "all", signal?: AbortSignal): Promise<KnowledgePage<KnowledgeDocument>>;
  create(enterpriseId: string, input: KnowledgeDocumentInput, signal?: AbortSignal): Promise<KnowledgeDocument>;
  importFile(enterpriseId: string, file: File, documentCode: string, title: string, signal?: AbortSignal): Promise<KnowledgeDocument>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<KnowledgeDocument>;
  update(enterpriseId: string, id: string, expectedUpdatedAt: string, input: KnowledgeDocumentPatch, signal?: AbortSignal): Promise<KnowledgeDocument>;
  query(enterpriseId: string, query: string, signal?: AbortSignal): Promise<KnowledgeSearch>;
  source(enterpriseId: string, evidence: KnowledgeEvidence, query: string, signal?: AbortSignal): Promise<KnowledgeSource>;
  submitQuestion(enterpriseId: string, query: string, idempotencyKey: string, signal?: AbortSignal): Promise<KnowledgeQuestion>;
  listQuestions(enterpriseId: string, page: number, signal?: AbortSignal): Promise<KnowledgePage<KnowledgeQuestionSummary>>;
  readQuestion(enterpriseId: string, id: string, signal?: AbortSignal): Promise<KnowledgeQuestion>;
  citation(enterpriseId: string, questionId: string, documentId: string, signal?: AbortSignal): Promise<KnowledgeSource>;
}
export type EnterpriseKnowledgeProps = Readonly<{
  api: EnterpriseKnowledgeApi;
  enterprise: { id: string; name: string; synthetic?: boolean } | null;
  /** Opaque host lifecycle key, never a token. Host must change it on identity/role/scope changes. */
  sessionKey: string;
  permissions: { view: boolean; operate: boolean; manage: boolean; query: boolean };
  /** CLOSED by default. Root opens only after original owner Job/budget/final fence acceptance. */
  questionsEnabled?: boolean;
  embedded?: boolean;
}>;
