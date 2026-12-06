import { decisionFailure, isDays, PAGE_SIZE, sameSnapshot, validRequestKey, validateDecision, validateDecisionPage, validateDecisionWord } from "./model";
import type { OverviewDays } from "../business-overview/types";
import type { DecisionApi, DecisionDetail, DecisionPage, DecisionPermissions, DecisionWord } from "./types";

type Binding = Readonly<{ days: OverviewDays; requestKey: string; recordId?: string }>;
export type DecisionState = Readonly<{
  days: OverviewDays; binding: Binding | null; detail: DecisionDetail | null; history: DecisionPage | null;
  requestedPage: number; pending: "create" | "history" | "detail" | "refresh" | "word" | null;
  error: string | null; notice: string | null; denied: boolean;
}>;
const initial = (days: OverviewDays): DecisionState => ({ days, binding: null, detail: null, history: null,
  requestedPage: 1, pending: null, error: null, notice: null, denied: false });

/** Memory-only UI lifecycle. The original server owner alone creates/settles Runs and persists reports. */
export function createDecisionController(options: {
  api: DecisionApi; enterpriseId: string; synthetic?: boolean; days: OverviewDays; permissions: DecisionPermissions;
  onDownload?: (file: DecisionWord) => void; requestKey?: () => string;
}) {
  let api = options.api, onDownload = options.onDownload, state = initial(options.days);
  let epoch = 0, disposed = false, abort: AbortController | null = null;
  // A period switch must not silently release a create whose HTTP outcome is unknown.
  const bindings = new Map<OverviewDays, Binding>(), listeners = new Set<() => void>();
  const set = (patch: Partial<DecisionState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const canView = () => !disposed && !state.denied;
  const canExecute = () => canView() && options.permissions.operate && options.permissions.execute && options.permissions.readRun;
  const validate = (result: DecisionDetail, id?: string, days?: OverviewDays) => validateDecision(result, options.enterpriseId, options.synthetic, id, days);
  async function run(kind: NonNullable<DecisionState["pending"]>, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!canView()) return;
    cancel(); const token = epoch; abort = new AbortController();
    const active = () => !disposed && token === epoch;
    set({ pending: kind, error: null, notice: null });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const failure = decisionFailure(error);
      if (failure.denied) { cancel(); bindings.clear(); set({ ...initial(state.days), denied: true, error: failure.message }); }
      else set({ error: failure.message, ...(failure.cancelled ? { detail: null, history: null } : {}) });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() { disposed = false; return controller.page(1); },
    dispose() { disposed = true; cancel(); bindings.clear(); set(initial(state.days)); },
    setApi(next: DecisionApi) {
      if (api === next) return;
      cancel(); api = next;
      set({ detail: null, history: null, pending: null, notice: "服务连接已更新，请刷新历史；原请求仍可恢复。" });
    },
    setOnDownload(next?: (file: DecisionWord) => void) { onDownload = next; },
    selectDays(days: OverviewDays) {
      if (!canView() || !isDays(days) || days === state.days) return;
      cancel();
      set({ days, binding: bindings.get(days) ?? null, detail: null, pending: null, error: null,
        notice: "周期已切换。当前统计与已保存报告分别读取；切换周期不会生成报告。" });
    },
    prepareNew() {
      if (!canExecute() || state.pending) return;
      bindings.delete(state.days);
      set({ binding: null, detail: null, error: null, notice: "已准备另建报告。点击“生成分析报告”才会新建请求并按需调用 AI。" });
    },
    submit() {
      if (!canExecute() || state.pending) return Promise.resolve();
      return run("create", async (signal, active) => {
        const binding = state.binding ?? { days: state.days, requestKey: (options.requestKey ?? (() => crypto.randomUUID()))() };
        if (!validRequestKey(binding.requestKey) || binding.days !== state.days) throw new Error("Invalid request binding");
        bindings.set(binding.days, binding); set({ binding, detail: null });
        const result = await api.create({ enterpriseId: options.enterpriseId, days: binding.days, requestKey: binding.requestKey }, signal);
        if (!active()) return;
        const detail = validate(result, binding.recordId, binding.days), saved = { ...binding, recordId: detail.question.id };
        bindings.set(binding.days, saved);
        set({ detail, binding: saved, notice: "此请求已保存。浏览、切换周期和下载不会调用 AI；处理中可同步原报告。" });
      });
    },
    page(page = state.requestedPage) {
      if (!canView() || state.pending || !Number.isSafeInteger(page) || page < 1
        || (state.history && page > Math.max(1, Math.ceil(state.history.total / PAGE_SIZE)))) return Promise.resolve();
      set({ requestedPage: page, history: null });
      return run("history", async (signal, active) => {
        const result = await api.list(options.enterpriseId, page, PAGE_SIZE, signal);
        if (active()) set({ history: validateDecisionPage(result, options.enterpriseId, page) });
      });
    },
    open(id: string) {
      const row = state.history?.items.find(q => q.id === id);
      if (!canView() || !row) return Promise.resolve();
      // Changing selection fences a prior detail/download, even if the transport ignores abort.
      set({ detail: null });
      return run("detail", async (signal, active) => {
        const result = await api.detail(options.enterpriseId, id, signal);
        if (active()) set({ detail: validate(result, id, row.days) });
      });
    },
    refresh() {
      const previous = state.detail;
      if (!canExecute() || !previous || state.pending) return Promise.resolve();
      return run("refresh", async (signal, active) => {
        const result = await api.refresh(options.enterpriseId, previous.question.id, signal);
        if (!active()) return;
        const detail = validate(result, previous.question.id, previous.question.days);
        if ((previous.question.runId !== null && detail.question.runId !== previous.question.runId)
          || detail.question.createdAt !== previous.question.createdAt || Date.parse(detail.question.updatedAt) < Date.parse(previous.question.updatedAt)
          || !sameSnapshot(previous.snapshot, detail.snapshot)) throw new Error("Saved report binding changed");
        set({ detail, notice: "已同步原报告与原 Run，没有新建分析请求。" });
      });
    },
    download() {
      const selected = state.detail;
      if (!canView() || !options.permissions.export || !onDownload || state.pending || !selected
        || !["succeeded", "empty"].includes(selected.question.status)) return Promise.resolve();
      return run("word", async (signal, active) => {
        // Validate the saved identity/period before requesting the server's source recheck.
        validate(selected, selected.question.id, selected.question.days);
        const file = await api.word(options.enterpriseId, selected.question.id, signal);
        if (!active() || state.detail !== selected) return;
        validateDecisionWord(file, selected.question.id);
        // Preserve the exact one-use fenced object. No URL, Blob clone or private sink here.
        if (active() && onDownload) { onDownload(file); if (active()) set({ notice: "Word 报告已交由授权下载入口处理。" }); }
      });
    },
  };
  return controller;
}
export type DecisionController = ReturnType<typeof createDecisionController>;
