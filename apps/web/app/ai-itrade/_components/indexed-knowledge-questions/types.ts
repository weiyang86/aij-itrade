import type { ChunkSource, IndexDetail, Page } from "../knowledge-index/types";
import type { TradeNewsRuntimeQuestion } from "../trade-news/types";
export type IndexSummary = Omit<IndexDetail, "capabilities">;
export type { ChunkSource, Page };
export type IndexedQuestion = Readonly<{
  mode: "chunk-lexical/v1"; index: IndexSummary; inputChunks: readonly ChunkSource[]; query: string; question: TradeNewsRuntimeQuestion;
}>;
export type IndexedQuestionSummary = Readonly<{
  mode: "chunk-lexical/v1"; index: IndexSummary; query: string;
  question: Pick<TradeNewsRuntimeQuestion, "id" | "status" | "createdAt" | "updatedAt">;
}>;
export type IndexedQuestionCitation = Readonly<{ mode: "chunk-lexical/v1"; questionId: string; index: IndexSummary; chunk: ChunkSource }>;
export type IndexedQuestionSubmit = Readonly<{ enterpriseId: string; indexId: string; query: string; requestKey: string }>;
export type IndexedKnowledgeQuestionsPermissions = Readonly<{ view: boolean; operate: boolean; query: boolean; modelExecute: boolean }>;
export interface IndexedKnowledgeQuestionsApi {
  indexes(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<Page<IndexSummary>>;
  submit(input: IndexedQuestionSubmit, signal?: AbortSignal): Promise<IndexedQuestion>;
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<Page<IndexedQuestionSummary>>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<IndexedQuestion>;
  citation(enterpriseId: string, id: string, chunkId: string, signal?: AbortSignal): Promise<IndexedQuestionCitation>;
}
export type IndexedKnowledgeQuestionsProps = Readonly<{
  api: IndexedKnowledgeQuestionsApi | null; enterprise: { id: string; name: string } | null;
  sessionKey: string; memberId: string; permissions: IndexedKnowledgeQuestionsPermissions;
}>;
