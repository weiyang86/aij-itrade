import type { SearchItem, SearchKind, SearchPage, SearchQuery, SearchTarget } from "./types";

export const validSearchId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
export const validSearchKind = (v: unknown): v is SearchKind => v === "marketing-task" || v === "trade-document";
export function searchText(v: unknown): string | null {
  if (typeof v !== "string" || v.includes("\0") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v)) return null;
  const q = v.normalize("NFKC").trim(), length = Array.from(q).length;
  return length >= 1 && length <= 80 ? q : null;
}
export function validSearchQuery(q: SearchQuery): boolean {
  return !!q && validSearchKind(q.kind) && searchText(q.q) === q.q && Number.isSafeInteger(q.page) && q.page >= 1 && q.page <= 10000
    && Number.isSafeInteger(q.pageSize) && q.pageSize >= 1 && q.pageSize <= 50;
}
export function validateSearchPage(value: unknown, enterpriseId: string, query: SearchQuery, signal?: AbortSignal): SearchPage {
  if (signal?.aborted) throw Object.assign(new Error("Search cancelled"), { name: "AbortError" });
  const fail = (): never => { throw new Error("Invalid business search response"); };
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
  const page = value as SearchPage;
  if (!validSearchId(enterpriseId) || !validSearchQuery(query) || !Array.isArray(page.items) || page.page !== query.page || page.pageSize !== query.pageSize
    || !Number.isSafeInteger(page.total) || page.total < 0 || page.total > 2147483647
    || page.items.length !== Math.min(query.pageSize, Math.max(0, page.total - (query.page - 1) * query.pageSize))) return fail();
  const ids = new Set<string>();
  for (const item of page.items) {
    if (!item || !validSearchId(item.id) || ids.has(item.id) || item.enterpriseId !== enterpriseId || item.kind !== query.kind
      || typeof item.title !== "string" || !item.title.trim() || item.title.length > 160 || item.title.includes("\0")
      || !Number.isSafeInteger(item.revision) || item.revision < 1 || item.revision > 2147483647 || typeof item.synthetic !== "boolean"
      || typeof item.updatedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(item.updatedAt)
      || !Number.isFinite(Date.parse(item.updatedAt)) || new Date(item.updatedAt).toISOString() !== item.updatedAt
      || Object.keys(item).some(k => !["id", "enterpriseId", "kind", "title", "revision", "updatedAt", "synthetic"].includes(k))) return fail();
    ids.add(item.id);
  }
  // Preserve the page object: the original fence's one-use receipt is keyed by its identity.
  return page;
}
/** Validated URL hints only. Original detail handlers reauthorize and reload current revision. */
export function searchUrl(query: { enterpriseId: string } & Partial<SearchQuery>): string {
  if (!validSearchId(query.enterpriseId) || (query.kind !== undefined && !validSearchKind(query.kind))
    || (query.q !== undefined && searchText(query.q) === null)
    || (query.page !== undefined && (!Number.isSafeInteger(query.page) || query.page < 1 || query.page > 10000))
    || (query.pageSize !== undefined && (!Number.isSafeInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 50))) throw new Error("Invalid search selectors");
  const params = new URLSearchParams({ enterpriseId: query.enterpriseId, kind: query.kind ?? "marketing-task" });
  if (query.q !== undefined) params.set("q", searchText(query.q)!);
  if (query.page !== undefined) params.set("page", String(query.page));
  if (query.pageSize !== undefined) params.set("pageSize", String(query.pageSize));
  return `/ai-itrade/search?${params}`;
}
export function searchTarget(item: SearchItem): SearchTarget {
  if (!item || !validSearchId(item.id) || !validSearchId(item.enterpriseId) || !validSearchKind(item.kind)
    || !Number.isSafeInteger(item.revision) || item.revision < 1 || item.revision > 2147483647) throw new Error("Invalid source selectors");
  const params = new URLSearchParams({ enterpriseId: item.enterpriseId, recordId: item.id, revision: String(item.revision) });
  return { href: `${item.kind === "marketing-task" ? "/ai-itrade/marketing" : "/ai-itrade/trade-documents"}?${params}`,
    enterpriseId: item.enterpriseId, recordId: item.id, kind: item.kind, revision: item.revision };
}
export function searchFailure(error: unknown): { message: string; denied: boolean; stale: boolean; cancelled: boolean } {
  const e = error && typeof error === "object" ? error as { status?: unknown; code?: unknown; name?: unknown } : {};
  const status = Number(e.status), denied = status === 401 || status === 403;
  return { denied, stale: e.code === "UI_RESPONSE_STALE", cancelled: e.name === "AbortError",
    message: status === 400 ? "请输入 1–80 个字符并检查搜索条件。" : status === 401 ? "登录已失效，请重新登录。"
      : status === 403 ? "当前账号无权搜索此企业。" : "搜索暂时不可用，请保留关键词后重试。" };
}
