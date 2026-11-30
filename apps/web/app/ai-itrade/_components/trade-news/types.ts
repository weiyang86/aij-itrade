import type { KnowledgeEvidence, KnowledgePage, KnowledgeQuestion, KnowledgeSource } from "../enterprise-knowledge/types";
export type { KnowledgePage };
export const categories = { newspaper: "读报样例", industry: "行业动态样例", policy: "政策资料样例" } as const;
export type TradeNewsCategory = keyof typeof categories;
export type TradeNewsSource = Readonly<{
  sourceDocumentId: string; sourceRevision: number; category: TradeNewsCategory; sampleDate: string;
  documentCode: string; title: string; updatedAt: string; synthetic: true;
}>;
/** Exact original runtime projection. Status succeeded describes Run, not an accepted answer. */
export type TradeNewsRuntimeQuestion = KnowledgeQuestion & Readonly<{ runtime?: Readonly<{
  runId: string; status: "queued" | "running" | "succeeded" | "failed"; promptVersion: string; traceId?: string; errorCode?: string;
}> }>;
export type TradeNewsQuestion = Readonly<{ source: TradeNewsSource; query: string; question: TradeNewsRuntimeQuestion }>;
export type TradeNewsSummary = Readonly<{ source: TradeNewsSource; query: string;
  question: Pick<TradeNewsRuntimeQuestion, "id" | "status" | "createdAt" | "updatedAt"> }>;
export type TradeNewsOriginal = Readonly<{ source: TradeNewsSource; original: KnowledgeSource }>;
export type TradeNewsExport = Readonly<{
  format: "ai-itrade-trade-news/v1"; enterpriseId: string; exportedAt: string; source: TradeNewsSource;
  questionId: string; question: string; status: TradeNewsRuntimeQuestion["status"]; answer: string | null;
  citations: readonly KnowledgeEvidence[]; createdAt: string;
}>;
export type TradeNewsSubmit = Readonly<{ enterpriseId: string; sourceDocumentId: string; sourceRevision: number; question: string; idempotencyKey: string }>;
export interface TradeNewsApi {
  sources(enterpriseId: string, category: TradeNewsCategory, page: number, pageSize: number, signal?: AbortSignal): Promise<KnowledgePage<TradeNewsSource>>;
  submit(input: TradeNewsSubmit, signal?: AbortSignal): Promise<TradeNewsQuestion>;
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<KnowledgePage<TradeNewsSummary>>;
  read(enterpriseId: string, id: string, signal?: AbortSignal): Promise<TradeNewsQuestion>;
  source(enterpriseId: string, id: string, signal?: AbortSignal): Promise<TradeNewsOriginal>;
  exportQuestion(enterpriseId: string, id: string, signal?: AbortSignal): Promise<TradeNewsExport>;
}
export type TradeNewsProps = Readonly<{
  api: TradeNewsApi; enterprise: { id: string; name: string; synthetic: boolean } | null;
  sessionKey: string; memberId: string; permissions: { view: boolean; operate: boolean; export: boolean };
  /** Root MUST consume the unchanged original SideEffectFence receipt before any Blob sink. */
  onExport?: (data: TradeNewsExport) => void;
}>;
