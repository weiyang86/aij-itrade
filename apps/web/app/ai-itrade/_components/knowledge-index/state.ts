import { failure, sameSource, sourceKey, validQuery, validateBuild, validateChunk, validateChunkSource, validateHit, validateIndex, validatePage, validateSelectableSource } from "./model";
import type { BuildInput, BuildResult, ChunkSource, ChunkView, IndexDetail, KnowledgeIndexApi, KnowledgeIndexPermissions, Page, SearchHit, SelectableSourceSummary } from "./types";

export type KnowledgeIndexState = Readonly<{
  sources: Page<SelectableSourceSummary> | null; indexes: Page<IndexDetail> | null; selected: SelectableSourceSummary | null;
  detail: IndexDetail | null; chunks: Page<ChunkView> | null; hits: Page<SearchHit> | null; source: ChunkSource | null;
  sourceTerms: readonly string[]; sourcePage: number | null; draft: string; query: string | null;
  pending: string | null; error: string | null; notice: string | null; denied: boolean; suspended: boolean;
  binding: BuildInput | null; buildResult: BuildResult | null; conflict: boolean;
}>;
type Options = { api: KnowledgeIndexApi; enterpriseId: string; permissions: KnowledgeIndexPermissions; requestKey?: () => string };
const blank = (): KnowledgeIndexState => ({ sources: null, indexes: null, selected: null, detail: null, chunks: null, hits: null, source: null,
  sourceTerms: [], sourcePage: null, draft: "", query: null, pending: null, error: null, notice: null, denied: false, suspended: false, binding: null, buildResult: null, conflict: false });
/** UI state only. Original server source owner and SideEffectFence retain authority. */
export function createKnowledgeIndexController(options: Options) {
  let s = blank(), api = options.api, disposed = false, generation = 0, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const canRead = options.permissions.view && options.permissions.query;
  const canBuild = canRead && options.permissions.operate && options.permissions.manage;
  const set = (patch: Partial<KnowledgeIndexState>) => { if (!disposed) { s = { ...s, ...patch }; listeners.forEach(fn => fn()); } };
  const cancel = () => { generation++; abort?.abort(); abort = null; };
  const allowed = () => !disposed && canRead && !s.denied && !s.suspended;
  const clearDerived = () => ({ detail: null, chunks: null, hits: null, source: null, sourceTerms: [], sourcePage: null } as const);
  async function run(label: string, operation: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
    if (!allowed() || s.pending) return;
    cancel(); const own = generation, currentAbort = new AbortController(); abort = currentAbort;
    const current = () => !disposed && own === generation && !currentAbort.signal.aborted;
    set({ pending: label, error: null, notice: null, source: null, sourceTerms: [], sourcePage: null });
    try { await operation(currentAbort.signal, current); }
    catch (error) {
      if (!current()) return;
      const f = failure(error);
      set({ ...clearDerived(), denied: f.denied, conflict: f.conflict, error: f.cancelled ? null : f.message,
        ...(f.denied ? { sources: null, indexes: null, selected: null, binding: null, buildResult: null } : {}) });
    } finally { if (current()) set({ pending: null }); }
  }
  const parseIndexes = (value: unknown, page: number, size = 20) => validatePage(value, page, size, x => validateIndex(x), x => x.id);
  const parseSources = (value: unknown, page: number) => validatePage(value, page, 20, validateSelectableSource, x => sourceKey(x.source));
  const c = {
    getSnapshot: () => s,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setApi(next: KnowledgeIndexApi) { if (api === next) return; cancel(); api = next; set({ ...blank() }); },
    start() { disposed = false; return c.load(); },
    dispose() { cancel(); disposed = true; s = blank(); listeners.clear(); },
    clearPrivate() { cancel(); set({ ...blank(), suspended: true }); },
    cancelPending() { if (!s.pending) return; cancel(); set({ ...clearDerived(), pending: null, error: s.binding ? "已停止等待构建结果，提交状态仍未知；重试将复用同一请求标识。" : "已取消等待，可重新加载。" }); },
    resume() { set({ suspended: false }); return c.load(); },
    load() { if (s.binding) return Promise.resolve(); return run("加载来源与索引", async (signal, current) => {
      const previous = s.selected;
      set({ sources: null, indexes: null, selected: null, ...clearDerived(), buildResult: null });
      const [sources, indexes] = await Promise.all([api.sources(options.enterpriseId, 1, 20, canBuild ? "manage" : "query", signal), api.indexes(options.enterpriseId, 1, 20, signal)]);
      if (current()) { const parsed = parseSources(sources, 1); set({ sources: parsed, indexes: parseIndexes(indexes, 1),
        selected: previous ? parsed.items.find(item => sameSource(item.source, previous.source)) ?? null : null }); }
    }); },
    sourceListPage(page: number) { return run("加载来源页", async (signal, current) => {
      if (!Number.isSafeInteger(page) || page < 1 || page > Math.max(1, Math.ceil((s.sources?.total ?? 0) / 20))) return;
      set({ sources: null }); const value = await api.sources(options.enterpriseId, page, 20, canBuild ? "manage" : "query", signal);
      if (current()) set({ sources: parseSources(value, page) });
    }); },
    indexListPage(page: number) { return run("加载索引页", async (signal, current) => {
      if (!Number.isSafeInteger(page) || page < 1 || page > Math.max(1, Math.ceil((s.indexes?.total ?? 0) / 20))) return;
      set({ indexes: null, ...clearDerived() }); const value = await api.indexes(options.enterpriseId, page, 20, signal);
      if (current()) set({ indexes: parseIndexes(value, page) });
    }); },
    select(source: SelectableSourceSummary) {
      if (!allowed() || s.pending || !s.sources?.items.includes(source) || s.binding) return;
      cancel(); set({ selected: source, buildResult: null, conflict: false, error: null, notice: null, ...clearDerived() });
    },
    edit(draft: string) { if (!allowed() || s.pending) return; cancel(); set({ draft, query: null, hits: null, source: null, sourceTerms: [], sourcePage: null, error: null }); },
    search(page = 1) { return run("词法检索", async (signal, current) => {
      const query = page === 1 ? s.draft.trim() : s.query;
      if (!query || !validQuery(s.draft) || !Number.isSafeInteger(page) || page < 1 || (page > 1 && page > Math.ceil((s.hits?.total ?? 0) / 20))) {
        set({ error: "请输入 1–500 个 UTF-16 字符的检索内容。", hits: null }); return;
      }
      set({ hits: null, query }); const value = await api.search(options.enterpriseId, query, page, 20, signal);
      if (current()) set({ hits: validatePage(value, page, 20, validateHit, h => `${h.indexId}/${h.id}`) });
    }); },
    openIndex(index: IndexDetail) { return run("读取索引与实际分块", async (signal, current) => {
      if (!s.indexes?.items.includes(index) && s.buildResult?.id !== index.id && s.detail?.id !== index.id) return;
      set({ detail: null, chunks: null }); const detail = validateIndex(await api.read(options.enterpriseId, index.id, signal), index.id);
      if (!current()) return;
      // The fresh server state is authoritative; a building/failed response has no chunks to open.
      set({ detail }); if (detail.state !== "ready") return;
      const chunks = await api.chunks(options.enterpriseId, index.id, 1, 20, signal);
      if (current()) set({ chunks: validatePage(chunks, 1, 20, v => validateChunk(v, detail), x => x.id) });
    }); },
    chunkListPage(page: number) { return run("加载分块页", async (signal, current) => {
      const detail = s.detail;
      if (!detail || detail.state !== "ready" || !Number.isSafeInteger(page) || page < 1 || page > Math.max(1, Math.ceil((s.chunks?.total ?? 0) / 20))) return;
      set({ chunks: null }); const chunks = await api.chunks(options.enterpriseId, detail.id, page, 20, signal);
      if (current()) set({ chunks: validatePage(chunks, page, 20, v => validateChunk(v, detail), x => x.id) });
    }); },
    openSource(chunk: ChunkView, terms: readonly string[] = []) { return run("核验精确原文", async (signal, current) => {
      if (!s.chunks?.items.includes(chunk) && !s.hits?.items.includes(chunk as SearchHit)) return;
      const detail = s.detail?.id === chunk.indexId ? s.detail : undefined;
      const value = await api.source(options.enterpriseId, chunk.indexId, chunk.id, signal);
      if (current()) { const source = validateChunkSource(value, chunk, detail); set({ source, sourceTerms: terms, sourcePage: source.pages[0]?.page ?? null }); }
    }); },
    closeSource() { cancel(); set({ source: null, sourceTerms: [], sourcePage: null, pending: null }); },
    page(page: number | null) { if (!s.source || (page !== null && !s.source.pages.some(p => p.page === page))) return; set({ sourcePage: page }); },
    build() { return run(s.binding ? "重试同一构建请求" : "核对版本并构建", async (signal, current) => {
      if (!canBuild || !s.selected || s.conflict) return;
      const selected = s.selected;
      if (!s.binding) {
        // Root's source serializer exposes latest attempt version after current-source authorization.
        // Old private revisions intentionally disappear from indexes; do not infer CAS from that list.
        const matching = s.indexes?.items.filter(index => sameSource(index.source, selected.source)) ?? [];
        if (matching.some(index => !index.capabilities.rebuild)) throw Object.assign(new Error("Build denied"), { status: 403 });
        set({ binding: { source: selected.source, expectedIndexVersion: selected.latestIndexVersion, requestKey: options.requestKey?.() ?? crypto.randomUUID() } });
      }
      const binding = s.binding!;
      const result = validateBuild(await api.build(options.enterpriseId, binding, signal));
      if (!current()) return;
      if (!sameSource(result.source, binding.source) || result.contentDigest !== selected.contentDigest || result.title !== selected.title
        || result.indexVersion !== (binding.expectedIndexVersion ?? 0) + 1) throw new Error("KNOWLEDGE_INDEX_CONTRACT_INVALID");
      set({ buildResult: result, detail: result, chunks: null, hits: null, binding: result.state === "building" ? binding : null, conflict: false,
        notice: result.state === "ready" ? `索引版本 ${result.indexVersion} 已就绪，共 ${result.chunkCount} 个实际分块。` : result.state === "failed" ? `构建失败：${result.failureCode}。可核对后发起新请求。` : "服务端状态为构建中；提交成功尚不代表可检索。可重试同一请求核验状态。" });
      // Keep the next build's CAS current after this confirmed attempt, even before a full refresh.
      set({ selected: { ...selected, latestIndexVersion: result.indexVersion }, sources: s.sources ? { ...s.sources, items: s.sources.items.map(item => sameSource(item.source, selected.source) ? { ...item, latestIndexVersion: result.indexVersion } : item) } : null });
      const indexes = await api.indexes(options.enterpriseId, s.indexes?.page ?? 1, 20, signal);
      if (current()) set({ indexes: parseIndexes(indexes, s.indexes?.page ?? 1) });
    }); },
    /** Explicitly discard an uncertain request only after the user elects to recheck CAS. */
    recheck() { if (!allowed() || s.pending) return; set({ binding: null, conflict: false, buildResult: null, ...clearDerived(), error: null, notice: "将重新读取当前来源列表和最新尝试版本；下一次构建使用新请求标识。" }); return c.load(); },
  };
  return c;
}
export type KnowledgeIndexController = ReturnType<typeof createKnowledgeIndexController>;
