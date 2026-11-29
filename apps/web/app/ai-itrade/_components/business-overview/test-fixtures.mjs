// Synthetic component/test inputs only; never imported by the product entry point.
export const ids = ["marketing-tasks", "marketing-results", "trade-documents", "recognized-documents", "review-reports", "campaign-drafts"];
export function snapshot(patch = {}) {
  const days = patch.days ?? 30, to = patch.asOf ?? "2026-11-29T00:00:00.000Z";
  return { enterpriseId: "enterprise-A", asOf: to, from: new Date(Date.parse(to) - days * 86400000).toISOString(), to,
    timeZone: "Asia/Shanghai", days, recordVisibility: "own-or-assigned", synthetic: true,
    metrics: ids.map((id, i) => ({ id, label: id, value: i === 5 ? null : i === 0 ? 21 : i,
      status: i === 5 ? "unavailable" : "ready", ...(i === 5 ? { reason: "活动统计尚未装配" } : {}),
      definition: `${id} 的服务器统计口径`, timeField: "created_at", dedupKey: "recordId" })), ...patch };
}
export function record(patch = {}) { return { id: "item-A", recordId: "record-A", kind: "marketing", title: "合成营销记录",
  createdAt: "2026-11-28T00:00:00.000Z", href: "/ai-itrade/marketing?recordId=record-A", ...patch }; }
export function details(query = {}, overview = snapshot(), patch = {}) {
  return { ...overview, metricId: query.metricId ?? "marketing-tasks", items: [record()], total: 21, page: query.page ?? 1, pageSize: query.pageSize ?? 20, ...patch };
}
export function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
