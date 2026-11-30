import type { KnowledgeRuntimeQuestion } from "../enterprise-knowledge-runtime/types";
import type { KnowledgeEvidence, KnowledgePage, KnowledgeQuestionSummary, KnowledgeSource } from "../enterprise-knowledge/types";

export const TRADE_NEWS_CATEGORIES = ["newspaper", "industry", "policy"] as const;
export type TradeNewsCategory = typeof TRADE_NEWS_CATEGORIES[number];
/** Metadata resolved by the server registry from an ORIGINAL immutable document version. */
export type TradeNewsSource = Readonly<{
  sourceDocumentId: string; sourceRevision: number; category: TradeNewsCategory;
  sampleDate: string; documentCode: string; title: string; updatedAt: string; synthetic: true;
}>;
export type TradeNewsQuestion = Readonly<{ source: TradeNewsSource; query: string; question: KnowledgeRuntimeQuestion }>;
export type TradeNewsSummary = Readonly<{ source: TradeNewsSource; query: string; question: Omit<KnowledgeQuestionSummary, "query"> }>;
export type TradeNewsOriginal = Readonly<{ source: TradeNewsSource; original: KnowledgeSource }>;
export type TradeNewsExport = Readonly<{
  format: "ai-itrade-trade-news/v1"; enterpriseId: string; exportedAt: string;
  source: TradeNewsSource; questionId: string; question: string; status: KnowledgeRuntimeQuestion["status"];
  answer: string | null; citations: readonly KnowledgeEvidence[]; createdAt: string;
}>;
export type { KnowledgePage };
