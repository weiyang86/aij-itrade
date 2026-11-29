import type { MarketingGenerationDetail } from "../marketing-workbench/marketing-generation-api";
import type { MarketingResultCompareProps } from "./types";
import { validResultId, validateResultDetail, validateResultExport } from "./response";

export type CompareState = Readonly<{
  detail: MarketingGenerationDetail | null; left: number | null; right: number | null;
  draft: string; draftFrom: number | null; hasDraft: boolean; confirmation: "load" | "save" | null;
  pending: "detail" | "save" | "export" | null; conflict: boolean; denied: boolean;
  error: string | null; notice: string | null;
}>;
type SourceState = Pick<MarketingResultCompareProps, "currentSourceRevision" | "sourceDirty" | "sourceBusy">;
const initial = (): CompareState => ({ detail: null, left: null, right: null, draft: "", draftFrom: null, hasDraft: false,
  confirmation: null, pending: null, conflict: false, denied: false, error: null, notice: null });
const stale = (error: unknown) => !!error && typeof error === "object" && "code" in error && error.code === "UI_RESPONSE_STALE";
const status = (error: unknown) => !stale(error) && error && typeof error === "object" && "status" in error ? Number(error.status) : 0;

/** Ephemeral compare/draft owner; persistence, authorization and the lifecycle fence stay with B9. */
export function createResultCompareController(options: MarketingResultCompareProps) {
  const binding = { enterpriseId: options.enterprise.id, taskId: options.taskId ?? "", generationId: options.generationId ?? "" };
  let source: SourceState = options, state = initial(), disposed = false, epoch = 0, abort: AbortController | null = null;
  let exportSink = options.onExport;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<CompareState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const valid = () => !!options.sessionKey && Object.values(binding).every(validResultId);
  const usable = () => !disposed && valid() && !state.denied;
  function blockedReason() {
    const row = state.detail?.generation;
    if (!options.enterprise.canEdit) return "当前账号没有营销操作权限，仅可查看、比较和授权导出。";
    if (!row) return "请先读取服务器生成记录。";
    if (!row.requestedByCurrentMember) return "仅原生成请求者可以保存恢复内容。";
    if (!row.sourceIsCurrent || row.sourceRevision !== source.currentSourceRevision) return "此结果属于历史源版本，仅可查看、比较和授权导出。请基于当前源任务重新生成。";
    if (source.sourceDirty) return "源任务有未保存输入，请先保存源任务并重新核对结果。";
    if (source.sourceBusy) return "源任务正在处理，请稍候再保存恢复内容。";
    if (row.status !== "succeeded") return "生成尚未成功，没有可恢复保存的结果。";
    if (row.resultRevision >= 1000) return "该生成已达到服务器 1000 个结果版本上限，不能继续保存。";
    if (state.conflict) return "服务器版本已变化，请重新读取后核对草稿，再确认保存。";
    return null;
  }
  function begin(pending: CompareState["pending"]) {
    const token = ++epoch; abort?.abort(); abort = new AbortController();
    set({ pending, error: null, notice: null, confirmation: null });
    return { signal: abort.signal, active: () => !disposed && token === epoch };
  }
  function failure(error: unknown) {
    const code = status(error);
    if (code === 401 || code === 403) {
      state = { ...initial(), denied: true };
      set({ error: code === 401 ? "登录已失效，请通过原宿主重新登录。" : "当前企业权限已失效，请通过原宿主重新核验。" }); return;
    }
    set({ ...(code === 409 ? { conflict: true } : {}), error: stale(error)
      ? "本次操作因会话重新核验而取消；当前草稿未保存。"
      : code === 409 ? "服务器版本或源任务已变化。未保存草稿已保留；请重新读取并核对后再确认保存。"
        : code === 400 ? "文案必须为 1–20000 字的非空文本。未保存草稿已保留。"
          : code === 404 ? "该任务或生成记录已不可访问，请从原面板重新选择。"
            : "操作未完成，请重试读取服务器记录；未保存草稿已保留。" });
  }
  function accept(value: MarketingGenerationDetail) {
    const revisions = value.versions.map(v => v.revision).sort((a, b) => a - b);
    set({ detail: value, left: revisions.includes(state.left ?? -1) ? state.left : revisions.at(-2) ?? revisions.at(-1) ?? null,
      right: revisions.includes(state.right ?? -1) ? state.right : revisions.at(-1) ?? null, conflict: false });
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    blockedReason,
    start() { disposed = false; return controller.reload(); },
    updateSource(value: SourceState, sink?: MarketingResultCompareProps["onExport"]) {
      const changed = source.currentSourceRevision !== value.currentSourceRevision || source.sourceDirty !== value.sourceDirty || source.sourceBusy !== value.sourceBusy;
      source = value; exportSink = sink;
      if (changed) set({ ...(state.confirmation && blockedReason() ? { confirmation: null } : {}) });
    },
    async reload() {
      if (!usable() || state.pending) return;
      const op = begin("detail");
      try {
        const value = await options.api.detail(binding.enterpriseId, binding.taskId, binding.generationId, op.signal);
        if (!op.active()) return;
        accept(validateResultDetail(value, binding, state.detail));
        if (state.hasDraft) set({ notice: "已更新服务器版本；未保存草稿保持原样。保存前请重新核对并确认。" });
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    dispose() { disposed = true; epoch++; abort?.abort(); set(initial()); },
    select(side: "left" | "right", revision: number) {
      if (!usable() || state.pending || state.confirmation || !state.detail?.versions.some(v => v.revision === revision)) return;
      set({ [side]: revision, notice: null });
    },
    requestLoad() {
      if (!usable() || state.pending || blockedReason() || !state.detail?.versions.some(v => v.revision === state.left)) return;
      if (state.hasDraft) { set({ confirmation: "load" }); return; }
      controller.confirmLoad();
    },
    confirmLoad() {
      if (!usable() || state.pending || blockedReason() || (state.hasDraft && state.confirmation !== "load")) return;
      const version = state.detail?.versions.find(v => v.revision === state.left);
      if (version) set({ draft: version.text, draftFrom: version.revision, hasDraft: true, confirmation: null,
        error: null, notice: "已载入独立草稿，尚未保存。确认保存后才会创建新版本，历史版本保持不变。" });
    },
    edit(text: string) {
      if (!usable() || state.pending || state.confirmation || blockedReason() || !state.hasDraft) return;
      set({ draft: text, notice: null });
    },
    requestSave() {
      if (!usable() || state.pending || blockedReason() || !state.hasDraft) return;
      if (!state.draft.trim() || state.draft.length > 20000) { set({ error: "文案必须为 1–20000 字的非空文本。未保存草稿已保留。" }); return; }
      set({ confirmation: "save", error: null, notice: null });
    },
    cancel() { if (!state.pending) set({ confirmation: null }); },
    async confirmSave() {
      if (!usable() || state.pending || state.confirmation !== "save" || blockedReason() || !state.hasDraft || !state.draft.trim() || state.draft.length > 20000) return;
      const before = state.detail!, text = state.draft;
      const op = begin("save");
      try {
        const value = await options.api.save(binding.taskId, binding.generationId, { enterpriseId: binding.enterpriseId,
          expectedResultRevision: before.generation.resultRevision, text }, op.signal);
        if (!op.active()) return;
        validateResultDetail(value, binding, before);
        if (value.generation.resultRevision !== before.generation.resultRevision + 1
          || value.versions.find(v => v.revision === value.generation.resultRevision)?.text !== text.trim()) throw new Error("Invalid save response");
        accept(value);
        set({ left: before.generation.resultRevision, right: value.generation.resultRevision, draft: "", draftFrom: null, hasDraft: false,
          notice: `已保存为服务器新版本 ${value.generation.resultRevision}，历史版本保持不变。` });
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async exportRevision(revision: number) {
      const saved = state.detail;
      if (!usable() || state.pending || state.confirmation || !options.enterprise.canExport || !exportSink
        || !saved?.versions.some(v => v.revision === revision)) return;
      const op = begin("export");
      try {
        const value = await options.api.exportVersion(binding.enterpriseId, binding.taskId, binding.generationId, revision, op.signal);
        if (!op.active()) return;
        validateResultExport(value, binding, saved, revision);
        await exportSink(value);
        if (op.active()) set({ notice: `已导出服务器保存版本 ${revision}，未保存草稿不包含在内。` });
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
  };
  return controller;
}
export type ResultCompareController = ReturnType<typeof createResultCompareController>;
