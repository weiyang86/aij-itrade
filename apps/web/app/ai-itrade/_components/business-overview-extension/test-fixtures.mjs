// Synthetic component inputs only; no database, session, API service or route.
import { snapshot as originalSnapshot, details as originalDetails } from "../business-overview/test-fixtures.mjs";
export { deferred, record } from "../business-overview/test-fixtures.mjs";
export function snapshot(patch = {}) {
  const original = originalSnapshot(patch);
  return { ...original, schemaVersion: 2, metrics: [...original.metrics,
    { id: "publication-records", label: "发布记录数（含已撤回）", value: 21, status: "ready", definition: "发布记录包含已撤回，不代表当前有效链接", timeField: "published_at", dedupKey: "publicationId" },
    { id: "lead-records", label: "线索记录数", value: 21, status: "ready", definition: "包含全部跟进状态，不代表唯一客户或成交", timeField: "created_at", dedupKey: "leadId" },
  ], ...patch };
}
export function extensionRecord(kind = "publication", patch = {}) {
  return { id: kind === "publication" ? "publication-A" : "lead-A", recordId: "record-A", kind, title: "合成活动标题",
    createdAt: "2026-11-28T00:00:00.000Z", campaignId: "campaign-A", publicationId: "publication-A", status: kind === "publication" ? "withdrawn" : "closed",
    href: `/ai-itrade/campaigns?${kind === "publication" ? "publicationId=publication-A" : "leadId=lead-A"}&recordId=record-A`, ...patch };
}
export function details(query = {}, overview = snapshot(), patch = {}) {
  const metricId = query.metricId ?? "publication-records", kind = metricId === "publication-records" ? "publication" : "lead";
  if (originalSnapshot().metrics.some(m => m.id === metricId)) return originalDetails(query, overview, patch);
  return { ...overview, schemaVersion: 2, metricId, items: [extensionRecord(kind)], total: 21, page: query.page ?? 1, pageSize: query.pageSize ?? 20, ...patch };
}
