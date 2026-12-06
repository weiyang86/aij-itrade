import { METRIC_IDS_V2, type MetricIdV2, type OverviewItemV2, type OverviewMetricV2 } from "../business-overview-extension/types";
import type { QuestionAnswer, QuestionDetail, QuestionId, QuestionPage, QuestionSnapshot, QuestionSummary } from "./types";

export const DECISION_IDS = ["d7", "d30", "d90"] as const;
export type DecisionId = typeof DECISION_IDS[number];
export const DECISIONS = Object.freeze({
  d7: { title: "业务综合分析报告", days: 7, metricIds: METRIC_IDS_V2 },
  d30: { title: "业务综合分析报告", days: 30, metricIds: METRIC_IDS_V2 },
  d90: { title: "业务综合分析报告", days: 90, metricIds: METRIC_IDS_V2 },
} as const);
export const isDecisionId = (id: unknown): id is DecisionId => typeof id === "string" && (DECISION_IDS as readonly string[]).includes(id);
export type DecisionSnapshot = Omit<QuestionSnapshot, "metrics" | "sources"> & {
  metrics: OverviewMetricV2[]; sources: (OverviewItemV2 & { metricId: MetricIdV2 })[];
};
export type DecisionAnswer = Omit<QuestionAnswer, "observations" | "nextChecks"> & {
  observations: { metricId: MetricIdV2; value: number; text: string }[];
  nextChecks: { metricId: MetricIdV2; text: string }[];
};
export type DecisionSummary = Omit<QuestionSummary, "questionId"> & { questionId: DecisionId };
export type DecisionDetail = { question: DecisionSummary; snapshot: DecisionSnapshot; answer: DecisionAnswer | null };
export type DecisionPage = Omit<QuestionPage, "items"> & { items: DecisionSummary[] };
export type SavedQuestionId = QuestionId | DecisionId;
export type SavedSnapshot = QuestionSnapshot | DecisionSnapshot;
export type SavedAnswer = QuestionAnswer | DecisionAnswer;
export type SavedSummary = QuestionSummary | DecisionSummary;
export type SavedDetail = QuestionDetail | DecisionDetail;
