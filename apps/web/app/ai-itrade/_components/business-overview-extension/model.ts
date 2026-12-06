import { PAGE_SIZE, safeRecordTarget, validateOverview, validateDetails, validateRange } from "../business-overview/model";
import { metricLabels, type OverviewDays } from "../business-overview/types";
import { LEAD_STATUSES } from "../leads/types";
import { metricLabelsV2, type MetricIdV2, type BusinessOverviewSnapshotV2, type OverviewDetailsV2, type OverviewRecordV2, type ExtensionRecord } from "./types";

export const metricIdsV2 = Object.keys(metricLabelsV2) as MetricIdV2[];
const originalIds = Object.keys(metricLabels);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const invalid = (): never => { throw new Error("Invalid business overview v2 response"); };
const integer = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const utc = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const extension = (row: OverviewRecordV2): row is ExtensionRecord => row.kind === "publication" || row.kind === "lead";

export function validateOverviewV2(value: BusinessOverviewSnapshotV2, enterpriseId: string, days: OverviewDays, synthetic?: boolean) {
  validateRange(value, enterpriseId, days, synthetic);
  if (value.schemaVersion !== 2 || !Array.isArray(value.metrics) || value.metrics.length !== 8
    || new Set(value.metrics.map(m => m?.id)).size !== 8) invalid();
  for (const m of value.metrics) {
    if (!m || !metricIdsV2.includes(m.id) || !text(m.label) || !text(m.definition) || !text(m.timeField) || !text(m.dedupKey)
      || (m.reason !== undefined && !text(m.reason))
      || !(m.status === "ready" && integer(m.value) || m.status === "unavailable" && m.value === null)) invalid();
  }
  // Original six definitions/validation remain owned by v1; v2 adds two isolated projections.
  validateOverview({ ...value, metrics: value.metrics.filter(m => originalIds.includes(m.id)) } as Parameters<typeof validateOverview>[0], enterpriseId, days, synthetic);
  return { ...value, metrics: metricIdsV2.map(id => value.metrics.find(m => m.id === id)!) };
}

/** Exact, local parent+child pairs only. No bare campaign landing page for extension records. */
export function safeRecordTargetV2(row: OverviewRecordV2) {
  if (!row) return false;
  if (!extension(row)) return safeRecordTarget(row);
  if (![row.id, row.recordId, row.campaignId].every(text) || typeof row.href !== "string") return false;
  if (row.kind === "publication" ? row.publicationId !== row.id : row.publicationId !== null && !text(row.publicationId)) return false;
  return row.href === `/ai-itrade/campaigns?${row.kind === "publication" ? "publicationId" : "leadId"}=${encodeURIComponent(row.id)}&recordId=${encodeURIComponent(row.recordId)}`;
}

export function validateDetailsV2(value: OverviewDetailsV2, overview: BusinessOverviewSnapshotV2, metricId: MetricIdV2, page: number) {
  if (!value || value.schemaVersion !== 2) invalid();
  if (originalIds.includes(metricId)) {
    validateDetails(value as Parameters<typeof validateDetails>[0], overview as Parameters<typeof validateDetails>[1], metricId as Parameters<typeof validateDetails>[2], page);
    return value;
  }
  validateRange(value, overview.enterpriseId, overview.days, overview.synthetic);
  if (value.asOf !== overview.asOf || value.from !== overview.from || value.to !== overview.to || value.recordVisibility !== overview.recordVisibility
    || value.metricId !== metricId || value.page !== page || value.pageSize !== PAGE_SIZE || !integer(value.total)
    || !Array.isArray(value.items) || value.items.length > PAGE_SIZE || value.items.length > value.total
    || new Set(value.items.map(row => row?.id)).size !== value.items.length) invalid();
  const kind = metricId === "publication-records" ? "publication" : "lead";
  for (const row of value.items) {
    if (!row || row.kind !== kind || !extension(row) || !safeRecordTargetV2(row) || !text(row.title) || !utc(row.createdAt)
      || Date.parse(row.createdAt) < Date.parse(value.from) || Date.parse(row.createdAt) >= Date.parse(value.to)
      || !(kind === "publication" ? ["published", "withdrawn"] : [...LEAD_STATUSES]).includes(row.status)) invalid();
  }
  return value;
}
