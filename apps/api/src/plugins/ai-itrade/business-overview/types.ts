export const METRIC_IDS = ["marketing-tasks", "marketing-results", "trade-documents", "recognized-documents", "review-reports", "campaign-drafts"] as const;
export type MetricId = typeof METRIC_IDS[number];
export type OverviewDays = 7 | 30 | 90;
export type OverviewWindow = { asOf: string; from: string; to: string; timeZone: "Asia/Shanghai"; days: OverviewDays };
export type OverviewMetadata = OverviewWindow & {
  enterpriseId: string; recordVisibility: "enterprise" | "own-or-assigned"; synthetic: boolean;
};
export type OverviewMetric = {
  id: MetricId; label: string; value: number | null; status: "ready" | "unavailable";
  reason?: string; definition: string; timeField: string; dedupKey: string;
};
export type BusinessOverview = OverviewMetadata & { metrics: OverviewMetric[] };
export type OverviewItem = {
  id: string; recordId: string; kind: "marketing" | "trade" | "campaign";
  title: string; createdAt: string; href: string;
};
export type BusinessOverviewDetails = OverviewMetadata & {
  metricId: MetricId; items: OverviewItem[]; total: number; page: number; pageSize: number;
};
