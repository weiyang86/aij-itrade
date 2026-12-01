import { searchFailure, searchText, validSearchId, validSearchKind, validateSearchPage } from "./model";
import type { BusinessSearchProps, SearchItem, SearchKind, SearchPage, SearchQuery, SearchTarget } from "./types";

export type BusinessSearchState = Readonly<{
  identityKey: string; enterpriseId: string | null; draft: string; kind: SearchKind;
  query: SearchQuery | null; result: SearchPage | null; pending: boolean; denied: boolean; suspended: boolean; error: string | null;
}>;
type QueryChanged = BusinessSearchProps["onQueryChange"];
const blank = (identityKey: string, enterpriseId: string | null): BusinessSearchState => ({ identityKey, enterpriseId,
  draft: "", kind: "marketing-task", query: null, result: null, pending: false, denied: false, suspended: false, error: null });

/** Ephemeral UI state only. No history, storage, identity or authorization owner is created. */
export function createBusinessSearchController(options: Pick<BusinessSearchProps, "api" | "identityKey" | "enterpriseId" | "initialQuery">) {
  let context = { api: options.api, identityKey: options.identityKey, enterpriseId: options.enterpriseId };
  let state = blank(context.identityKey, context.enterpriseId), disposed = false, generation = 0, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const initial = options.initialQuery;
  if (initial) state = { ...state, draft: typeof initial.q === "string" ? initial.q : "",
    kind: validSearchKind(initial.kind) ? initial.kind : "marketing-task" };
  let initialPending = !!searchText(state.draft);
  const set = (patch: Partial<BusinessSearchState>) => {
    if (!disposed) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); }
  };
  const cancel = () => { generation++; abort?.abort(); abort = null; };
  const allowed = () => !disposed && !!context.identityKey.trim() && validSearchId(context.enterpriseId) && !state.denied && !state.suspended;
  async function load(query: SearchQuery, onQueryChange?: QueryChanged) {
    if (!allowed()) return;
    cancel(); const own = generation, binding = context, current = new AbortController(); abort = current;
    set({ query, draft: query.q, result: null, pending: true, error: null });
    try {
      onQueryChange?.(query);
      if (disposed || own !== generation || current.signal.aborted) return;
      const value = await binding.api.search(binding.enterpriseId!, query, current.signal);
      if (disposed || own !== generation || current.signal.aborted) return;
      const result = validateSearchPage(value, binding.enterpriseId!, query, current.signal);
      set({ result });
    } catch (error) {
      if (disposed || own !== generation) return;
      const f = searchFailure(error);
      set({ result: null, denied: f.denied, suspended: f.stale,
        error: f.stale || f.cancelled ? null : f.message });
    } finally { if (!disposed && own === generation) set({ pending: false }); }
  }
  const c = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    bind(next: Pick<BusinessSearchProps, "api" | "identityKey" | "enterpriseId">) {
      if (context.identityKey === next.identityKey && context.enterpriseId === next.enterpriseId && context.api === next.api) return;
      cancel(); context = { ...next }; initialPending = false;
      state = blank(next.identityKey, next.enterpriseId); listeners.forEach(fn => fn());
    },
    start(onQueryChange?: QueryChanged) {
      disposed = false;
      if (initialPending) {
        initialPending = false;
        const q = searchText(state.draft)!;
        const page = Number.isSafeInteger(initial?.page) && initial!.page! >= 1 && initial!.page! <= 10000 ? initial!.page! : 1;
        const pageSize = Number.isSafeInteger(initial?.pageSize) && initial!.pageSize! >= 1 && initial!.pageSize! <= 50 ? initial!.pageSize! : 20;
        return load({ kind: state.kind, q, page, pageSize }, onQueryChange);
      }
      if (state.query && !state.result && !state.pending && !state.denied && !state.suspended) return load(state.query, onQueryChange);
      return Promise.resolve();
    },
    dispose() { cancel(); disposed = true; state = { ...state, result: null, pending: false }; listeners.clear(); },
    edit(draft: string) {
      if (!allowed()) return;
      cancel(); set({ draft, query: null, result: null, pending: false, error: null });
    },
    selectKind(kind: SearchKind) {
      if (!allowed() || !validSearchKind(kind) || kind === state.kind) return;
      cancel(); set({ kind, query: null, result: null, pending: false, error: null });
    },
    submit(onQueryChange?: QueryChanged) {
      if (!allowed()) return Promise.resolve();
      const q = searchText(state.draft);
      if (!q) {
        cancel(); set({ result: null, query: null, pending: false, error: state.draft.trim() ? "请输入 1–80 个字符。" : null });
        return Promise.resolve();
      }
      return load({ kind: state.kind, q, page: 1, pageSize: state.query?.pageSize ?? 20 }, onQueryChange);
    },
    page(page: number, onQueryChange?: QueryChanged) {
      if (!allowed() || !state.query || !state.result || state.pending || !Number.isSafeInteger(page) || page < 1 || page > 10000
        || page > Math.max(1, Math.ceil(state.result.total / state.query.pageSize))) return Promise.resolve();
      return load({ ...state.query, page }, onQueryChange);
    },
    retry(onQueryChange?: QueryChanged) { return state.query ? load(state.query, onQueryChange) : c.submit(onQueryChange); },
    open(item: SearchItem, identityKey: string, enterpriseId: string | null, onOpen: (target: SearchTarget) => void) {
      if (!allowed() || state.pending || !state.result || identityKey !== context.identityKey || enterpriseId !== context.enterpriseId
        || item.enterpriseId !== context.enterpriseId || item.kind !== state.kind || !state.result.items.includes(item)) return;
      try { context.api.open(state.result, item, onOpen); set({ result: null }); }
      catch (error) { const f = searchFailure(error); set({ result: null, suspended: f.stale, error: f.stale ? null : "搜索结果已失效，请重新搜索。" }); }
    },
  };
  return c;
}
export type BusinessSearchController = ReturnType<typeof createBusinessSearchController>;
