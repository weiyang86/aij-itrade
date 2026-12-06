import type { OverviewDays, OverviewRange, OverviewRecord } from "../business-overview/types";
import type { ExtensionRecord, MetricIdV2, OverviewMetricV2 } from "../business-overview-extension/types";
import type { QuestionSummary } from "../business-questions/types";

export type DecisionId = "d7" | "d30" | "d90";
export type DecisionSummary = Omit<QuestionSummary, "questionId"> & { questionId: DecisionId };
export type DecisionSource = (OverviewRecord | (Omit<ExtensionRecord, "kind" | "publicationId"> &
  ({ kind: "publication"; publicationId: string } | { kind: "lead"; publicationId: string | null }))) & { metricId: MetricIdV2 };
export type DecisionSnapshot = OverviewRange & Readonly<{
  metrics: readonly OverviewMetricV2[];
  sources: readonly DecisionSource[];
  sourceRecordIds: readonly string[];
}>;
export type DecisionAnswer = Readonly<{
  summary: string;
  observations: readonly { metricId: MetricIdV2; value: number; text: string }[];
  nextChecks: readonly { metricId: MetricIdV2; text: string }[];
}>;
export type DecisionDetail = Readonly<{ question: DecisionSummary; snapshot: DecisionSnapshot; answer: DecisionAnswer | null }>;
export type DecisionPage = Readonly<{ items: readonly DecisionSummary[]; total: number; page: number; pageSize: number }>;
/** Keep the ORIGINAL object: the host consumes its one-use SideEffectFence receipt. */
export type DecisionWord = Readonly<{ blob: Blob; originalName: string }>;
export type CreateDecision = Readonly<{ enterpriseId: string; days: OverviewDays; requestKey: string }>;
export type DecisionPermissions = Readonly<{ operate: boolean; export: boolean; execute: boolean; readRun: boolean }>;
export interface DecisionApi {
  create(input: CreateDecision, signal?: AbortSignal): Promise<DecisionDetail>;
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<DecisionPage>;
  detail(enterpriseId: string, id: string, signal?: AbortSignal): Promise<DecisionDetail>;
  refresh(enterpriseId: string, id: string, signal?: AbortSignal): Promise<DecisionDetail>;
  word(enterpriseId: string, id: string, signal?: AbortSignal): Promise<DecisionWord>;
}
