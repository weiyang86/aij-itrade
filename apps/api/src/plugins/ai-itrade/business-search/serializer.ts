import { ServiceUnavailableException } from "@nestjs/common";
import { searchId, searchKind } from "./input";
import type { BusinessSearchItem, BusinessSearchPage, BusinessSearchQuery, BusinessSearchRawPage } from "./types";

const unavailable = (): never => { throw new ServiceUnavailableException("Business search storage unavailable"); };
/** Whitelist the safe title projection; never spread a storage/source object into the wire. */
export function serializeBusinessSearchPage(raw: BusinessSearchRawPage, query: BusinessSearchQuery, synthetic: boolean): BusinessSearchPage {
  if (!raw || !Array.isArray(raw.items) || !Number.isSafeInteger(raw.total) || raw.total < 0 || raw.total > 2147483647
    || raw.items.length !== Math.min(query.pageSize, Math.max(0, raw.total - (query.page - 1) * query.pageSize))) return unavailable();
  const ids = new Set<string>();
  const items: BusinessSearchItem[] = raw.items.map(row => {
    if (!row || !searchId(row.id) || ids.has(row.id) || row.enterpriseId !== query.enterpriseId || !searchKind(row.kind) || row.kind !== query.kind
      || typeof row.title !== "string" || !row.title.trim() || row.title.length > 160 || row.title.includes("\0")
      || !Number.isSafeInteger(row.revision) || row.revision < 1 || row.revision > 2147483647 || row.synthetic !== synthetic) return unavailable();
    const date = row.updatedAt instanceof Date ? row.updatedAt : typeof row.updatedAt === "string" ? new Date(row.updatedAt) : null;
    if (!date || !Number.isFinite(date.getTime())) return unavailable();
    ids.add(row.id);
    return { id: row.id, enterpriseId: row.enterpriseId, kind: row.kind, title: row.title, revision: row.revision,
      updatedAt: date.toISOString(), synthetic: row.synthetic };
  });
  return { items, total: raw.total, page: query.page, pageSize: query.pageSize };
}
