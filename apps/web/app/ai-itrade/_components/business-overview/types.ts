export const metricLabels = {
  "marketing-tasks": "营销任务",
  "marketing-results": "已保存文案版本",
  "trade-documents": "贸易文档",
  "recognized-documents": "有效识别文档",
  "review-reports": "已保存报告",
  "campaign-drafts": "活动草稿",
} as const;
export type MetricId = keyof typeof metricLabels;
export type OverviewDays = 7 | 30 | 90;
export type RecordKind = "marketing" | "trade" | "campaign";
export type OverviewRange = Readonly<{
  enterpriseId: string; asOf: string; from: string; to: string; timeZone: "Asia/Shanghai";
  days: OverviewDays; recordVisibility: "enterprise" | "own-or-assigned"; synthetic: boolean;
}>;
export type OverviewMetric = Readonly<{
  id: MetricId; label: string; value: number | null; status: "ready" | "unavailable";
  reason?: string; definition: string; timeField: string; dedupKey: string;
}>;
export type BusinessOverviewSnapshot = OverviewRange & Readonly<{ metrics: readonly OverviewMetric[] }>;
export type OverviewRecord = Readonly<{ id: string; recordId: string; kind: RecordKind; title: string; createdAt: string; href: string }>;
export type OverviewDetails = OverviewRange & Readonly<{
  metricId: MetricId; items: readonly OverviewRecord[]; total: number; page: number; pageSize: number;
}>;
export type OverviewQuery = Readonly<{ enterpriseId: string; days: OverviewDays; asOf?: string; signal?: AbortSignal }>;
export type OverviewDetailsQuery = OverviewQuery & Readonly<{ metricId: MetricId; page: number; pageSize: number }>;
export interface BusinessOverviewApi {
  overview(query: OverviewQuery): Promise<BusinessOverviewSnapshot>;
  details(query: OverviewDetailsQuery): Promise<OverviewDetails>;
}
export type OpenOverviewRecord = Pick<OverviewRecord, "kind" | "recordId" | "id" | "href">;
export type BusinessOverviewProps = Readonly<{
  api: BusinessOverviewApi;
  enterprise: { id: string; name: string; synthetic?: boolean } | null;
  /** Opaque host identity/session reset key, never an authentication credential. */
  sessionKey: string;
  onOpenRecord?: (record: OpenOverviewRecord) => void;
}>;
