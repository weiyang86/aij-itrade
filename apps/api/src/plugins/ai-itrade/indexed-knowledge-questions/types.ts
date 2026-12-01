import type { KnowledgeRuntimeQuestion } from "../enterprise-knowledge-runtime/types";
import type { ChunkSource, IndexSummary, Page, PageInput } from "../knowledge-index/types";

export const INDEXED_QUESTION_MODE = "chunk-lexical/v1" as const;
/** Immutable selected index + exact persisted chunks supplied to the ORIGINAL question. */
export type IndexedQuestionBinding = Readonly<{
  mode: typeof INDEXED_QUESTION_MODE; index: IndexSummary; inputChunks: readonly ChunkSource[];
}>;
export type IndexedQuestion = IndexedQuestionBinding & Readonly<{ query: string; question: KnowledgeRuntimeQuestion }>;
export type IndexedQuestionSummary = Readonly<{
  mode: typeof INDEXED_QUESTION_MODE; index: IndexSummary; query: string;
  question: Pick<KnowledgeRuntimeQuestion, "id" | "status" | "createdAt" | "updatedAt">;
}>;
export type IndexedQuestionCitation = Readonly<{
  mode: typeof INDEXED_QUESTION_MODE; questionId: string; index: IndexSummary; chunk: ChunkSource;
}>;
export type IndexedQuestionSubmit = Readonly<{ indexId: string; query: string; requestKey: string }>;
export type { Page, PageInput, IndexSummary, ChunkSource };
