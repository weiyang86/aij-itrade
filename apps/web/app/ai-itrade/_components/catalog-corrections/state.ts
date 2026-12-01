import { failure } from "../industry-catalog/model";
import { decodeCorrectionDetail, decodeCorrectionResult, decodeCorrectionSource } from "./decoder";
import type { CatalogCorrectionsProps, CorrectionDetail, CorrectionInput, CorrectionSource } from "./types";
type Binding = { key: string; expectedAttempt: number; input: CorrectionInput };
export type CorrectionsState = { detail: CorrectionDetail | null; source: CorrectionSource | null; draft: CorrectionInput; binding: Binding | null;
  pending: string | null; error: string; notice: string; denied: boolean; suspended: boolean; confirming: boolean };
const initial = (): CorrectionsState => ({ detail: null, source: null, draft: { documentCode: "", title: "", content: "" }, binding: null,
  pending: null, error: "", notice: "", denied: false, suspended: false, confirming: false });
export function createCatalogCorrectionsController(options: { api: CatalogCorrectionsProps["api"]; enterpriseId: string; rowId: string;
  permissions: CatalogCorrectionsProps["permissions"]; enabled?: boolean; requestKey?: () => string }) {
  let api = options.api, state = initial(), epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<VoidFunction>();
  const set = (patch: Partial<CorrectionsState>) => { state = { ...state, ...patch }; listeners.forEach(f => f()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const view = () => !disposed && !state.denied && !state.suspended && options.enabled === true && options.permissions.view && options.permissions.manage;
  const write = () => view() && options.permissions.operate;
  async function run(kind: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!view() || state.pending) return;
    const ticket = ++epoch; abort = new AbortController(); const active = () => !disposed && ticket === epoch;
    set({ pending: kind, error: "", notice: "", confirming: false });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const f = failure(error);
      if (f.denied) { cancel(); set({ ...initial(), denied: true, error: f.message }); }
      else if (f.cancelled) { cancel(); set({ ...initial(), suspended: true, notice: "读取已取消，请重新加载。" }); }
      else set({ error: f.status === 409 ? "尝试数量、请求输入或原资料发生冲突，请重新核验历史后编辑。" : f.status === 400 ? "输入不符合要求，请检查编号、标题、正文与字节上限。" : f.message, source: null,
        ...([404, 409].includes(f.status) || kind === "load" ? { detail: null } : {}) });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const c = {
    getSnapshot: () => state,
    subscribe(listener: VoidFunction) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setApi(next: CatalogCorrectionsProps["api"]) { api = next; },
    start() { disposed = false; return c.reload(); },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() { cancel(); set({ ...initial(), suspended: true, notice: "修正内容已收起，请重新加载当前企业。" }); },
    resume() { if (disposed || state.denied) return Promise.resolve(); set({ suspended: false }); return c.reload(); },
    reload() {
      if (!view() || state.pending) return Promise.resolve(); set({ detail: null, source: null, confirming: false });
      return run("load", async (signal, active) => {
        const detail = decodeCorrectionDetail(await api.detail(options.enterpriseId, options.rowId, signal), options.rowId);
        if (active()) set({ detail, binding: null });
      });
    },
    changeDraft(patch: Partial<CorrectionInput>) { if (write() && !state.pending && !state.binding && !state.detail?.resolved) set({ draft: { ...state.draft, ...patch }, confirming: false }); },
    requestSubmit() {
      if (!write() || state.pending || !state.detail || (!state.binding && (state.detail.resolved || state.detail.attempts.length >= 3 || !state.draft.documentCode.trim() || !state.draft.title.trim() || !state.draft.content.trim()))) return;
      set({ confirming: true });
    },
    cancelSubmit() { set({ confirming: false }); },
    submit() {
      if (!write() || !state.confirming || !state.detail || state.pending) return Promise.resolve();
      if (!state.binding && (state.detail.resolved || state.detail.attempts.length >= 3)) { set({ confirming: false }); return Promise.resolve(); }
      const binding = state.binding ?? { key: (options.requestKey ?? (() => crypto.randomUUID()))(), expectedAttempt: state.detail.attempts.length, input: { ...state.draft } };
      set({ binding, source: null });
      return run("correct", async (signal, active) => {
        const result = decodeCorrectionResult(await api.correct(options.enterpriseId, options.rowId, binding.input, binding.key, binding.expectedAttempt, signal), options.rowId);
        if (!active()) return;
        const attempt = result.attempts[binding.expectedAttempt];
        const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([binding.input.documentCode, binding.input.title, binding.input.content]))))].map(b => b.toString(16).padStart(2, "0")).join("");
        if (!active()) return;
        if (!attempt || attempt.inputDigest !== digest) throw new Error("修正响应与本次输入不一致。");
        const { idempotentReplay, ...detail } = result;
        set({ detail, binding: null, notice: attempt.status === "failed" ? "字段校验未通过，已记录本次尝试。输入已保留，可编辑后再次确认。"
          : idempotentReplay ? "已恢复同一修正请求的结果。" : "修正已保存，原批次与失败行保持原样。" });
      });
    },
    source(attemptId: string) {
      if (!view() || state.pending || !state.detail) return Promise.resolve();
      const detail = state.detail, attempt = detail.attempts.find(a => a.id === attemptId);
      if (!attempt || attempt.status === "failed") return Promise.resolve(); set({ source: null });
      return run("source", async (signal, active) => {
        const source = await decodeCorrectionSource(await api.source(options.enterpriseId, options.rowId, attemptId, signal), { rowId: options.rowId, batchId: detail.row.batchId, attempt });
        if (active()) set({ source });
      });
    },
    closeSource() { if (!state.pending) set({ source: null }); },
  };
  return c;
}
export type CatalogCorrectionsController = ReturnType<typeof createCatalogCorrectionsController>;
