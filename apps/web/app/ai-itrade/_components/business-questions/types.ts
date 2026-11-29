import type { MetricId, OverviewMetric, OverviewRange, OverviewRecord } from "../business-overview/types";
export { metricLabels } from "../business-overview/types";
export type { MetricId } from "../business-overview/types";

const all: readonly MetricId[] = ["marketing-tasks", "marketing-results", "trade-documents", "recognized-documents", "review-reports", "campaign-drafts"];
export const questions = {
  q1: { title: "近七天业务处理记录概览", days: 7, metricIds: all },
  q2: { title: "近三十天营销任务与已保存文案版本", days: 30, metricIds: ["marketing-tasks", "marketing-results"] },
  q3: { title: "近三十天贸易文档与有效识别", days: 30, metricIds: ["trade-documents", "recognized-documents"] },
  q4: { title: "近三十天已保存报告与活动草稿", days: 30, metricIds: ["review-reports", "campaign-drafts"] },
  q5: { title: "近九十天记录结构及后续人工核实建议", days: 90, metricIds: all },
} as const;
export type QuestionId = keyof typeof questions;
export type QuestionStatus = "queued" | "running" | "succeeded" | "failed" | "empty";
export type QuestionSnapshot = OverviewRange & Readonly<{
  metrics: readonly OverviewMetric[];
  sources: readonly (OverviewRecord & { metricId: MetricId })[];
  sourceRecordIds: readonly string[];
}>;
export type QuestionSummary = Readonly<{
  id: string; enterpriseId: string; questionId: QuestionId; title: string; days: 7 | 30 | 90;
  status: QuestionStatus; runId: string | null; traceId: string | null;
  createdAt: string; updatedAt: string; errorCode: string | null;
}>;
export type QuestionAnswer = Readonly<{
  summary: string;
  observations: readonly { metricId: MetricId; value: number; text: string }[];
  nextChecks: readonly { metricId: MetricId; text: string }[];
}>;
export type QuestionDetail = Readonly<{ question: QuestionSummary; snapshot: QuestionSnapshot; answer: QuestionAnswer | null }>;
/** Export remains the ORIGINAL fenced JSON object. The root alone owns its delivery sink. */
export type QuestionExport = QuestionDetail & Readonly<{ format: "ai-itrade-business-question/v1"; exportedAt: string }>;
export type QuestionPage = Readonly<{ items: readonly QuestionSummary[]; total: number; page: number; pageSize: number }>;
export type CreateQuestion = Readonly<{ enterpriseId: string; questionId: QuestionId; requestKey: string }>;
export interface BusinessQuestionsApi {
  create(input: CreateQuestion, signal?: AbortSignal): Promise<QuestionDetail>;
  list(enterpriseId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<QuestionPage>;
  detail(enterpriseId: string, id: string, signal?: AbortSignal): Promise<QuestionDetail>;
  refresh(enterpriseId: string, id: string, signal?: AbortSignal): Promise<QuestionDetail>;
  exportVersion(enterpriseId: string, id: string, signal?: AbortSignal): Promise<QuestionExport>;
}
export type BusinessQuestionsProps = Readonly<{
  api: BusinessQuestionsApi;
  enterprise: { id: string; name: string; synthetic?: boolean } | null;
  /** Opaque host lifecycle key, never a credential. */
  sessionKey: string;
  permissions: { view: boolean; operate: boolean; export: boolean };
  executeAllowed: boolean; readRunAllowed: boolean;
  onExport?: (data: QuestionExport) => void;
}>;
