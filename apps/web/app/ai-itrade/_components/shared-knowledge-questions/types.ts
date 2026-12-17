import type { SharingPage, SharingPublishedItem } from "../knowledge-sharing/types";
import type { KnowledgeEvidence, KnowledgeSource } from "../enterprise-knowledge/types";
import type { TradeNewsRuntimeQuestion } from "../trade-news/types";
export type { SharingPage };
/** Structural S1 match with API types.ts; exact B13 SharingPublishedItem metadata. */
export type SharedKnowledgeSource = SharingPublishedItem;
export type SharedKnowledgeQuestion = Readonly<{ source: SharedKnowledgeSource; query: string; question: TradeNewsRuntimeQuestion }>;
export type SharedKnowledgeSummary = Readonly<{ source: SharedKnowledgeSource; query: string;
  question: Pick<TradeNewsRuntimeQuestion, "id" | "status" | "createdAt" | "updatedAt"> }>;
export type SharedKnowledgeOriginal = Readonly<{ source: SharedKnowledgeSource; original: Omit<KnowledgeSource, "sourceState"> & { sourceState: "PUBLISHED_VERSION" } }>;
export type SharedKnowledgeExport = Readonly<{
  format: "ai-itrade-shared-knowledge-question/v1"; enterpriseId: string; exportedAt: string; source: SharedKnowledgeSource;
  questionId: string; question: string; status: TradeNewsRuntimeQuestion["status"]; answer: string | null;
  citations: readonly KnowledgeEvidence[]; createdAt: string;
}>;
export type SharedKnowledgeSubmit = Readonly<{ enterpriseId: string; publicationId: string; question: string; idempotencyKey: string }>;
export interface SharedKnowledgeQuestionsApi {
  sources(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<SharingPage<SharedKnowledgeSource>>;
  submit(input: SharedKnowledgeSubmit, signal?: AbortSignal): Promise<SharedKnowledgeQuestion>;
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<SharingPage<SharedKnowledgeSummary>>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<SharedKnowledgeQuestion>;
  source(enterpriseId: string, id: string, signal?: AbortSignal): Promise<SharedKnowledgeOriginal>;
  exportQuestion(enterpriseId: string, id: string, signal?: AbortSignal): Promise<SharedKnowledgeExport>;
}
export type SharedKnowledgeQuestionsProps = Readonly<{
  /** Null until root wires the original live identity fence and owner. */
  api: SharedKnowledgeQuestionsApi | null; enterprise: { id: string; name: string; synthetic?: boolean } | null;
  sessionKey: string; memberId: string; permissions: { view: boolean; operate: boolean; export: boolean };
  fixedSource?: SharedKnowledgeSource;
  initialTab?: "question" | "history";
  /** Root consumes the unchanged one-use original SideEffectFence receipt before any Blob sink. */
  onExport?: (data: SharedKnowledgeExport) => void;
}>;
