import { metricLabels as originalLabels, type BusinessOverviewProps, type BusinessOverviewSnapshot, type OverviewDetails, type OverviewMetric, type OverviewQuery, type OverviewRecord } from "../business-overview/types";
import type { CampaignPublication } from "../campaign-publication/api";
import type { LeadStatus } from "../leads/types";

export const metricLabelsV2 = { ...originalLabels, "publication-records": "发布记录数（含已撤回）", "lead-records": "线索记录数" } as const;
export type MetricIdV2 = keyof typeof metricLabelsV2;
export type OverviewMetricV2 = Omit<OverviewMetric, "id"> & { id: MetricIdV2 };
export type BusinessOverviewSnapshotV2 = Omit<BusinessOverviewSnapshot, "metrics"> & { schemaVersion: 2; metrics: readonly OverviewMetricV2[] };
export type ExtensionRecord = Omit<OverviewRecord, "kind"> & {
  kind: "publication" | "lead"; campaignId: string; publicationId: string | null; status: CampaignPublication["status"] | LeadStatus;
};
export type OverviewRecordV2 = OverviewRecord | ExtensionRecord;
export type OverviewDetailsV2 = Omit<OverviewDetails, "metricId" | "items"> & { schemaVersion: 2; metricId: MetricIdV2; items: readonly OverviewRecordV2[] };
export interface BusinessOverviewApiV2 {
  overview(query: OverviewQuery): Promise<BusinessOverviewSnapshotV2>;
  details(query: OverviewQuery & { metricId: MetricIdV2; page: number; pageSize: number }): Promise<OverviewDetailsV2>;
}
export type OpenOverviewRecordV2 = Pick<OverviewRecord, "kind" | "recordId" | "id" | "href">
  | Pick<ExtensionRecord, "kind" | "recordId" | "id" | "href" | "campaignId" | "publicationId">;
export type BusinessOverviewPropsV2 = Omit<BusinessOverviewProps, "api" | "onOpenRecord"> & {
  api: BusinessOverviewApiV2; onOpenRecord?: (record: OpenOverviewRecordV2) => void;
};
