import type { KnowledgeRuntimeQuestion } from "../enterprise-knowledge-runtime/types";
import type { KnowledgeEvidence, KnowledgeQuestionSummary, KnowledgeSource } from "../enterprise-knowledge/types";
import type { SharingPage, SharingPublishedItem } from "../knowledge-sharing/types";

/** Exact B13 published directory shape; only current, published entries are admitted. */
export type SharedKnowledgeSource = SharingPublishedItem;
export type SharedKnowledgeQuestion = Readonly<{ source: SharedKnowledgeSource; query: string; question: KnowledgeRuntimeQuestion }>;
export type SharedKnowledgeSummary = Readonly<{ source: SharedKnowledgeSource; query: string; question: Omit<KnowledgeQuestionSummary, "query"> }>;
/** Immutable published version, even when a newer PRIVATE draft exists. */
export type SharedKnowledgeOriginal = Readonly<{ source: SharedKnowledgeSource;
  original: Omit<KnowledgeSource, "sourceState"> & { sourceState: "PUBLISHED_VERSION" } }>;
export type SharedKnowledgeExport = Readonly<{
  format: "ai-itrade-shared-knowledge-question/v1"; enterpriseId: string; exportedAt: string;
  source: SharedKnowledgeSource; questionId: string; question: string; status: KnowledgeRuntimeQuestion["status"];
  answer: string | null; citations: readonly KnowledgeEvidence[]; createdAt: string;
}>;
export type { SharingPage };
