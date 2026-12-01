import type { AuditKind, AuditSource } from "../../../../components/ai-itrade/enterprise-business-audit";
export function sourceDetailPath(source: AuditSource) {
  if (![source.enterpriseId, source.recordId].every(value => /^[A-Za-z0-9_-]{1,128}$/.test(value))) throw new Error("Invalid source selector");
  const query = new URLSearchParams({ enterpriseId: source.enterpriseId });
  if (source.kind === "marketing-task" || source.kind === "trade-document") {
    query.set("page", "1"); query.set("pageSize", "20");
    return `/plugins/ai-itrade/admin/ledger/${source.kind === "marketing-task" ? "marketing" : "trade"}/${source.recordId}?${query}`;
  }
  if (source.kind !== "marketing-campaign" && source.kind !== "marketing-task-lead") throw new Error("Invalid source kind");
  // The original campaign/lead detail DTO accepts enterpriseId only.
  return `/admin/plugins/ai-itrade/campaign-leads/${source.kind === "marketing-campaign" ? "campaigns" : "leads"}/${source.recordId}?${query}`;
}
export function businessAuditUrl(kind: AuditKind, enterpriseId: string, correlationId: string, resourceId?: string) {
  if (![enterpriseId, correlationId, ...(resourceId ? [resourceId] : [])].every(value => /^[A-Za-z0-9_-]{1,128}$/.test(value))) throw new Error("Invalid audit selector");
  return "/admin/plugins/ai-itrade/business-audit?" + new URLSearchParams({ kind, enterpriseId, correlationId, ...(resourceId ? { resourceId } : {}) });
}
type MenuNode = { path: string | null; children: readonly MenuNode[] };
export function hasBusinessAuditMenu(nodes: readonly MenuNode[]): boolean {
  return nodes.some(node => node.path === "/admin/plugins/ai-itrade/business-audit"
    || hasBusinessAuditMenu(node.children));
}
