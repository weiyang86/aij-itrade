import { metricLabelsV2, type BusinessOverviewSnapshotV2, type MetricIdV2 } from "../business-overview-extension/types";

export const compositionIds = ["marketing-tasks", "trade-documents", "campaign-drafts", "lead-records"] as const satisfies readonly MetricIdV2[];
export const chartColors = ["#55e3f1", "#b19dff", "#72c7ff", "#72e4b5"] as const;
export const countText = (value: number | null) => value === null ? "未接入" : value.toLocaleString("zh-CN");

/** Presentation only. Validation, identity and metric definitions stay with the original V2 owner. */
export function deriveCountCharts(snapshot: BusinessOverviewSnapshotV2) {
  const bars = snapshot.metrics.map(metric => ({
    id: metric.id, label: metricLabelsV2[metric.id], value: metric.value,
    available: metric.status === "ready" && metric.value !== null,
    reason: metric.reason,
  }));
  const max = Math.max(0, ...bars.map(row => row.available ? row.value! : 0));
  const rows = compositionIds.map((id, index) => ({
    ...bars.find(row => row.id === id)!, color: chartColors[index],
  }));
  const complete = rows.every(row => row.available);
  // BigInt preserves the exact sum even when individually valid server counts are large.
  const total = complete ? rows.reduce((sum, row) => sum + BigInt(row.value!), BigInt(0)) : null;
  const hasRecords = total !== null && total > BigInt(0);
  let offset = 0;
  const slices = rows.map(row => {
    const fraction = hasRecords ? row.value! / Number(total!) : null;
    const slice = { ...row, fraction, offset };
    offset += fraction ?? 0;
    return slice;
  });
  return { bars, max, slices, complete, total, empty: complete && !hasRecords };
}
