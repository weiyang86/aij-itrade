import { METRIC_IDS, type OverviewItem, type OverviewMetadata, type OverviewMetric } from "../business-overview/types";
import type { LeadStatus } from "../leads/leads.dto";
import type { CampaignPublication } from "../campaign-publication/campaign-publication.dto";

export const EXTENSION_METRIC_IDS = ["publication-records", "lead-records"] as const;
export type ExtensionMetricId = typeof EXTENSION_METRIC_IDS[number];
export const METRIC_IDS_V2 = [...METRIC_IDS, ...EXTENSION_METRIC_IDS] as const;
export type MetricIdV2 = typeof METRIC_IDS_V2[number];
export type OverviewMetricV2 = Omit<OverviewMetric, "id"> & { id: MetricIdV2 };
export type ExtensionItem = Omit<OverviewItem, "kind"> & { campaignId: string } & (
  { kind: "publication"; publicationId: string; status: CampaignPublication["status"] }
  | { kind: "lead"; publicationId: string | null; status: LeadStatus }
);
export type OverviewItemV2 = OverviewItem | ExtensionItem;
export type BusinessOverviewV2 = OverviewMetadata & { schemaVersion: 2; metrics: OverviewMetricV2[] };
export type BusinessOverviewDetailsV2 = OverviewMetadata & {
  schemaVersion: 2; metricId: MetricIdV2; items: OverviewItemV2[]; total: number; page: number; pageSize: number;
};
