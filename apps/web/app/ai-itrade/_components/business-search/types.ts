export type SearchKind = "marketing-task" | "trade-document";
export type SearchQuery = { kind: SearchKind; q: string; page: number; pageSize: number };
export type SearchItem = { id: string; enterpriseId: string; kind: SearchKind; title: string; revision: number; updatedAt: string; synthetic: boolean };
export type SearchPage = { items: readonly SearchItem[]; total: number; page: number; pageSize: number };
export type SearchTarget = { href: string; enterpriseId: string; recordId: string; kind: SearchKind; revision: number };
export interface BusinessSearchApi {
  search(enterpriseId: string, query: SearchQuery, signal?: AbortSignal): Promise<SearchPage>;
  /** Consumes the unchanged original SideEffectFence page receipt before navigation. */
  open(page: SearchPage, item: SearchItem, onOpen: (target: SearchTarget) => void): void;
}
export type BusinessSearchProps = {
  identityKey: string; enterpriseId: string | null; api: BusinessSearchApi;
  initialQuery?: Partial<SearchQuery>;
  onQueryChange?: (query: SearchQuery) => void;
  onOpen: (target: SearchTarget) => void;
};
