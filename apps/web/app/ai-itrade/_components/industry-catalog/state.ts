import { failure, validateBatch, validateDirectory, validatePage, validateSearch, validateSource } from "./model";
import { industrySample, sampleCsv } from "./samples";
import type { Batch, BatchSummary, Directory, ImportInput, Industry, IndustryCatalogProps, Page, Row, Search, Source, Theme } from "./types";
export type Draft = { industry: "sample-industry-1" | "sample-industry-2" | "sample-industry-3"; theme: "compliance" | "overseas-market" | "trade-operations"; format: "text" | "csv"; documentCode: string; title: string; content: string; csv: string };
export type CatalogState = { directory: Directory | null; batches: Page<BatchSummary> | null; batch: Batch | null; source: Source | null;
  search: Search | null; query: string; draft: Draft; binding: { key: string; input: ImportInput } | null; page: number; filters: { industry?: Industry; theme?: Theme };
  pending: string | null; error: string; notice: string; denied: boolean; suspended: boolean };
const initial = (): CatalogState => ({ directory: null, batches: null, batch: null, source: null, search: null, query: "", draft: { industry: "sample-industry-1", theme: "compliance", format: "text", documentCode: "", title: "", content: "", csv: "" },
  binding: null, page: 1, filters: {}, pending: null, error: "", notice: "", denied: false, suspended: false });
export function createIndustryCatalogController(options: { api: IndustryCatalogProps["api"]; enterpriseId: string; permissions: IndustryCatalogProps["permissions"]; enabled?: boolean; requestKey?: () => string }) {
  let api = options.api, state = initial(), epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<VoidFunction>();
  const set = (patch: Partial<CatalogState>) => { state = { ...state, ...patch }; listeners.forEach(f => f()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const view = () => !disposed && !state.denied && !state.suspended && options.enabled === true && options.permissions.view;
  const manage = () => view() && options.permissions.manage;
  const write = () => manage() && options.permissions.operate;
  async function run(kind: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!view() || state.pending) return;
    const ticket = ++epoch; abort = new AbortController(); const active = () => !disposed && ticket === epoch;
    set({ pending: kind, error: "", notice: "" });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return; const f = failure(error);
      if (f.denied) { cancel(); set({ ...initial(), denied: true, error: f.message }); }
      else if (f.cancelled) { cancel(); set({ ...initial(), suspended: true, notice: "读取已取消，请重新加载。" }); }
      else set({ error: f.message, source: null, ...(kind === "detail" ? { batch: null } : {}), ...(kind === "query" ? { search: null } : {}) });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const c = {
    getSnapshot: () => state,
    subscribe(listener: VoidFunction) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setApi(next: IndustryCatalogProps["api"]) { api = next; },
    start() { disposed = false; return manage() ? c.reload() : Promise.resolve(); },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() { cancel(); set({ ...initial(), suspended: true, notice: "资料已收起，请重新加载当前企业。" }); },
    resume() { if (disposed || state.denied) return Promise.resolve(); set({ suspended: false }); return manage() ? c.reload() : Promise.resolve(); },
    reload(page = state.page, filters = state.filters) {
      if (!manage() || state.pending || !Number.isSafeInteger(page) || page < 1 || page > 10000) return Promise.resolve();
      set({ batches: null, batch: null, source: null, page, filters });
      return run("list", async (signal, active) => {
        const directory = validateDirectory(await api.directory(options.enterpriseId, signal));
        const batches = validatePage(await api.list(options.enterpriseId, page, filters, signal), page);
        if (active()) set({ directory, batches });
      });
    },
    changeDraft(patch: Partial<Draft>) { if (write() && !state.pending && !state.binding) set({ draft: { ...state.draft, ...patch } }); },
    loadSample() {
      if (!write() || !state.directory || state.pending || state.binding) return;
      const sample = industrySample(state.draft.industry, state.draft.theme);
      if (!sample) return;
      set({ draft: { ...state.draft, documentCode: sample.documentCode, title: sample.title, content: sample.content, csv: sampleCsv(sample) },
        error: "", notice: "样例已填入草稿，尚未导入。请人工核对后使用原导入按钮保存。" });
    },
    newImport() { if (write() && !state.pending) set({ binding: null, batch: null, source: null, draft: initial().draft, error: "", notice: "" }); },
    submit() {
      if (!write() || !state.directory || state.pending) return Promise.resolve();
      const d = state.draft;
      if (!state.binding && (d.format === "csv" ? !d.csv.trim() : !d.documentCode.trim() || !d.title.trim() || !d.content.trim())) return Promise.resolve();
      const input: ImportInput = d.format === "csv" ? { industry: d.industry, theme: d.theme, format: "csv", csv: d.csv }
        : { industry: d.industry, theme: d.theme, format: "text", documentCode: d.documentCode, title: d.title, content: d.content };
      const binding = state.binding ?? { key: (options.requestKey ?? (() => crypto.randomUUID()))(), input };
      set({ binding, source: null });
      return run("import", async (signal, active) => {
        const batch = validateBatch(await api.import(options.enterpriseId, binding.input, binding.key, signal));
        if (active()) set({ batch, batches: null, notice: batch.idempotentReplay ? "已恢复同一导入结果。" : "导入结果已保存，可刷新批次列表。" });
      });
    },
    detail(id: string) {
      if (!manage() || state.pending) return Promise.resolve(); set({ batch: null, source: null });
      return run("detail", async (signal, active) => { const batch = validateBatch(await api.detail(options.enterpriseId, id, signal), id); if (active()) set({ batch }); });
    },
    source(row: Pick<Row, "id" | "documentId" | "revision" | "checksum">) {
      if (!manage() || state.pending || !row.documentId || !row.revision || !row.checksum) return Promise.resolve();
      const known = state.batch?.rows.some(r => r.id === row.id && r.documentId === row.documentId && r.revision === row.revision && r.checksum === row.checksum)
        || state.search?.items.some(r => r.rowId === row.id && r.documentId === row.documentId && r.revision === row.revision && r.checksum === row.checksum);
      if (!known) return Promise.resolve(); set({ source: null });
      return run("source", async (signal, active) => { const source = await validateSource(await api.source(options.enterpriseId, row.id, signal), row); if (active()) set({ source }); });
    },
    closeSource() { if (!state.pending) set({ source: null }); },
    changeQuery(query: string) { if (view() && options.permissions.query && !state.pending) set({ query }); },
    query() {
      if (!view() || !options.permissions.query || !state.query.trim() || state.pending) return Promise.resolve(); set({ search: null, source: null });
      return run("query", async (signal, active) => { const search = validateSearch(await api.query(options.enterpriseId, state.query, signal)); if (active()) set({ search }); });
    },
  };
  return c;
}
export type IndustryCatalogController = ReturnType<typeof createIndustryCatalogController>;
