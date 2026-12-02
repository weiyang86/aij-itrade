import { validateBatch, validatePage as validateCatalogPage } from "../industry-catalog/model";
import { failure, validateIndex, validatePage as validateIndexPage } from "../knowledge-index/model";
import type { Batch, BatchSummary, IndustryCatalogApi, Page as CatalogPage } from "../industry-catalog/types";
import type { IndexDetail, KnowledgeIndexApi, KnowledgeIndexPermissions, Page } from "../knowledge-index/types";

export type LakehouseState = Readonly<{
  batches: CatalogPage<BatchSummary> | null;
  indexes: Page<IndexDetail> | null;
  batch: Batch | null;
  pending: string | null;
  error: string | null;
  denied: boolean;
  suspended: boolean;
}>;
type Options = Readonly<{ enterpriseId: string; catalogApi: IndustryCatalogApi; indexApi: KnowledgeIndexApi;
  permissions: KnowledgeIndexPermissions }>;
const empty = (): LakehouseState => ({ batches: null, indexes: null, batch: null, pending: null, error: null, denied: false, suspended: false });
const pageNumber = (v: number) => Number.isSafeInteger(v) && v >= 1 && v <= 10000;

/** Read orchestration only; the original APIs retain authentication, authorization and response truth.
 * At most two list reads per refresh, sequential, with no crawling, source-body reads or writes. */
export function createLakehouseController(options: Options) {
  let state = empty(), disposed = false, epoch = 0, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const canCatalog = options.permissions.view && options.permissions.manage;
  const canIndex = options.permissions.view && options.permissions.query;
  const set = (patch: Partial<LakehouseState>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const allowed = () => !disposed && options.permissions.view && !state.denied && !state.suspended;
  async function run(label: string, operation: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
    if (!allowed() || state.pending) return;
    cancel(); const generation = epoch, request = new AbortController(); abort = request;
    const current = () => !disposed && generation === epoch && !request.signal.aborted;
    set({ pending: label, error: null });
    try { await operation(request.signal, current); }
    catch (error) {
      if (!current()) return;
      const f = failure(error);
      if (f.denied) { cancel(); set({ ...empty(), denied: true, error: "当前会话或知识权限已失效，请重新进入。" }); }
      else if (f.cancelled) { cancel(); set({ ...empty(), suspended: true }); }
      else {
        const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
        const message = status === 404 ? "该批次或来源已不可用，请刷新当前列表。"
          : status === 409 ? "资料版本已变化，请刷新后重新核对。"
          : status === 503 ? "资料服务暂未就绪，请稍后重试。" : "读取未完成，请重试。";
        set({ error: `${message} 保留上次已载入数据与已打开资料中的输入。${f.code ? ` 代码：${f.code}` : ""}${f.cid ? ` · CID：${f.cid}` : ""}` });
      }
    } finally { if (current()) { abort = null; set({ pending: null }); } }
  }
  const parseIndexes = (raw: unknown, page: number) => validateIndexPage(raw, page, 20, v => validateIndex(v), v => v.id);
  const c = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() { disposed = false; return c.reload(); },
    dispose() { cancel(); disposed = true; state = empty(); listeners.clear(); },
    clearPrivate() { cancel(); set({ ...empty(), suspended: true }); },
    resume() { if (disposed || state.denied) return Promise.resolve(); set({ suspended: false }); return c.reload(); },
    reload() {
      return run("正在读取批次与索引", async (signal, current) => {
        const batchPage = state.batches?.page ?? 1, indexPage = state.indexes?.page ?? 1;
        // Never keep a detail from a previous list snapshot in the refreshed lineage.
        set({ batch: null });
        if (canCatalog) {
          const raw = await options.catalogApi.list(options.enterpriseId, batchPage, {}, signal);
          if (!current()) return;
          set({ batches: validateCatalogPage(raw, batchPage) });
        }
        if (canIndex && current()) {
          const raw = await options.indexApi.indexes(options.enterpriseId, indexPage, 20, signal);
          if (current()) set({ indexes: parseIndexes(raw, indexPage) });
        }
      });
    },
    batchPage(page: number) {
      if (!canCatalog || !pageNumber(page) || page > Math.max(1, Math.ceil((state.batches?.total ?? 0) / 20))) return Promise.resolve();
      return run("正在读取批次页", async (signal, current) => {
        set({ batch: null });
        const raw = await options.catalogApi.list(options.enterpriseId, page, {}, signal);
        if (current()) set({ batches: validateCatalogPage(raw, page) });
      });
    },
    indexPage(page: number) {
      if (!canIndex || !pageNumber(page) || page > Math.max(1, Math.ceil((state.indexes?.total ?? 0) / 20))) return Promise.resolve();
      return run("正在读取索引页", async (signal, current) => {
        const raw = await options.indexApi.indexes(options.enterpriseId, page, 20, signal);
        if (current()) set({ indexes: parseIndexes(raw, page) });
      });
    },
    selectBatch(id: string) {
      if (!canCatalog || !state.batches?.items.some(batch => batch.id === id)) return Promise.resolve();
      return run("正在核验逐行结果", async (signal, current) => {
        set({ batch: null });
        const raw = await options.catalogApi.detail(options.enterpriseId, id, signal);
        if (current()) set({ batch: validateBatch(raw, id) });
      });
    },
  };
  return c;
}
export type LakehouseController = ReturnType<typeof createLakehouseController>;
