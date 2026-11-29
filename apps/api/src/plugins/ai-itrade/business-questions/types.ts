import type { MetricId, OverviewItem, OverviewMetric } from "../business-overview/types";

export const QUESTION_IDS = ["q1", "q2", "q3", "q4", "q5"] as const;
export type QuestionId = typeof QUESTION_IDS[number];
export type QuestionDefinition = Readonly<{ title: string; days: 7 | 30 | 90; metricIds: readonly MetricId[] }>;
const all: readonly MetricId[] = ["marketing-tasks", "marketing-results", "trade-documents", "recognized-documents", "review-reports", "campaign-drafts"];
export const QUESTIONS: Readonly<Record<QuestionId, QuestionDefinition>> = Object.freeze({
  q1: { title: "近七天业务处理记录概览", days: 7, metricIds: all },
  q2: { title: "近三十天营销任务与已保存文案版本", days: 30, metricIds: ["marketing-tasks", "marketing-results"] },
  q3: { title: "近三十天贸易文档与有效识别", days: 30, metricIds: ["trade-documents", "recognized-documents"] },
  q4: { title: "近三十天已保存报告与活动草稿", days: 30, metricIds: ["review-reports", "campaign-drafts"] },
  q5: { title: "近九十天记录结构及后续人工核实建议", days: 90, metricIds: all },
});
export type QuestionSnapshot = {
  enterpriseId: string; asOf: string; from: string; to: string; timeZone: "Asia/Shanghai"; days: 7 | 30 | 90;
  recordVisibility: "enterprise" | "own-or-assigned"; synthetic: boolean;
  metrics: OverviewMetric[]; sources: (OverviewItem & { metricId: MetricId })[]; sourceRecordIds: string[];
};
export type QuestionAnswer = {
  summary: string; observations: { metricId: MetricId; value: number; text: string }[];
  nextChecks: { metricId: MetricId; text: string }[];
};
export type QuestionStatus = "queued" | "running" | "succeeded" | "failed" | "empty";
export type QuestionSummary = {
  id: string; enterpriseId: string; questionId: QuestionId; title: string; days: 7 | 30 | 90;
  status: QuestionStatus; runId: string | null; traceId: string | null;
  createdAt: string; updatedAt: string; errorCode: string | null;
};
export type QuestionDetail = { question: QuestionSummary; snapshot: QuestionSnapshot; answer: QuestionAnswer | null };
export type QuestionPage = { items: QuestionSummary[]; total: number; page: number; pageSize: number };
