import { PAGE_SIZE, isQuestionId, questionFailure, validRequestKey, validateExport, validatePage, validateQuestion } from "./model";
import type { BusinessQuestionsApi, BusinessQuestionsProps, QuestionDetail, QuestionExport, QuestionId, QuestionPage } from "./types";

type Binding = Readonly<{ questionId: QuestionId; requestKey: string; recordId?: string }>;
export type BusinessQuestionsState = Readonly<{
  selected: QuestionId; binding: Binding | null; detail: QuestionDetail | null; history: QuestionPage | null;
  requestedPage: number; pending: "create" | "history" | "detail" | "refresh" | "export" | null;
  error: string | null; notice: string | null; denied: boolean;
}>;
const initial = (): BusinessQuestionsState => ({ selected: "q1", binding: null, detail: null, history: null, requestedPage: 1, pending: null, error: null, notice: null, denied: false });

/** Memory-only lifecycle. Server owns persistence, idempotency, authorization and original Runs. */
export function createBusinessQuestionsController(options: {
  api: BusinessQuestionsApi; enterpriseId: string; synthetic?: boolean;
  permissions: BusinessQuestionsProps["permissions"]; executeAllowed: boolean; readRunAllowed: boolean;
  onExport?: (data: QuestionExport) => void;
  /** Test seam only; production uses browser crypto, never time-based recovery keys. */
  requestKey?: () => string;
}) {
  let api = options.api, onExport = options.onExport, state = initial();
  let epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<BusinessQuestionsState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const canView = () => !disposed && !state.denied && options.permissions.view;
  const canExecute = () => canView() && options.permissions.operate && options.executeAllowed && options.readRunAllowed;
  const validate = (result: QuestionDetail, id?: string, q?: QuestionId) => validateQuestion(result, options.enterpriseId, options.synthetic, id, q);
  async function run(kind: NonNullable<BusinessQuestionsState["pending"]>, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!canView() || state.pending) return;
    const token = ++epoch; abort = new AbortController(); const active = () => !disposed && epoch === token;
    set({ pending: kind, error: null, notice: null });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const failure = questionFailure(error);
      if (failure.denied) { cancel(); set({ ...initial(), denied: true, error: failure.message }); }
      else if (failure.cancelled) { cancel(); set({ detail: null, history: null, pending: null, notice: "请求已取消，请在当前授权范围内重新加载；原请求键保持不变。" }); }
      else set({ error: failure.message });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() { disposed = false; return controller.page(1); },
    dispose() { disposed = true; cancel(); set(initial()); },
    setApi(next: BusinessQuestionsApi) { api = next; },
    setOnExport(next?: (data: QuestionExport) => void) { onExport = next; },
    select(id: QuestionId) { if (canView() && !state.pending && !state.binding && isQuestionId(id)) set({ selected: id, error: null }); },
    newQuestion() {
      if (!canExecute() || state.pending) return;
      // This explicit user action alone releases an existing request key.
      set({ binding: null, detail: null, error: null, notice: "已准备另建问数；下一次发起将使用新请求键。" });
    },
    submit() {
      if (!canExecute() || state.pending) return Promise.resolve();
      return run("create", async (signal, active) => {
        const binding: Binding = state.binding ?? { questionId: state.selected, requestKey: (options.requestKey ?? (() => crypto.randomUUID()))() };
        if (!validRequestKey(binding.requestKey) || !isQuestionId(binding.questionId)) throw new Error("Invalid request binding");
        set({ binding });
        const result = await api.create({ enterpriseId: options.enterpriseId, questionId: binding.questionId, requestKey: binding.requestKey }, signal);
        if (!active()) return;
        const detail = validate(result, binding.recordId, binding.questionId);
        set({ detail, binding: { ...binding, recordId: detail.question.id }, notice: "已保存此请求。结果及原 Run 状态以服务端返回为准；可刷新历史或同步原 Run。" });
      });
    },
    page(page = state.requestedPage) {
      if (!canView() || state.pending || !Number.isSafeInteger(page) || page < 1
        || (state.history && page > Math.max(1, Math.ceil(state.history.total / PAGE_SIZE)))) return Promise.resolve();
      set({ requestedPage: page, history: null });
      return run("history", async (signal, active) => {
        const result = await api.list(options.enterpriseId, page, PAGE_SIZE, signal);
        if (active()) set({ history: validatePage(result, options.enterpriseId, page) });
      });
    },
    open(id: string) {
      const row = state.history?.items.find(item => item.id === id);
      if (!canView() || state.pending || !row) return Promise.resolve();
      set({ detail: null });
      return run("detail", async (signal, active) => {
        const result = await api.detail(options.enterpriseId, id, signal);
        if (active()) set({ detail: validate(result, id, row.questionId) });
      });
    },
    refresh() {
      const previous = state.detail?.question, id = previous?.id;
      if (!canExecute() || !id || !previous || state.pending) return Promise.resolve();
      return run("refresh", async (signal, active) => {
        const result = await api.refresh(options.enterpriseId, id, signal);
        if (!active()) return;
        const detail = validate(result, id, previous.questionId);
        if (previous.runId !== null && detail.question.runId !== previous.runId) throw new Error("Original Run changed");
        set({ detail });
      });
    },
    exportVersion() {
      const detail = state.detail;
      if (!canView() || !options.permissions.export || !detail || !onExport || state.pending) return Promise.resolve();
      return run("export", async (signal, active) => {
        const result = await api.exportVersion(options.enterpriseId, detail.question.id, signal);
        if (!active()) return;
        validateExport(result, options.enterpriseId, options.synthetic, detail.question.id, detail.question.questionId);
        // Keep the SDK fence receipt: no cloning, Blob, URL or private download sink.
        if (active() && onExport) { onExport(result); set({ notice: "JSON 已交由宿主导出。" }); }
      });
    },
  };
  return controller;
}
export type BusinessQuestionsController = ReturnType<typeof createBusinessQuestionsController>;
