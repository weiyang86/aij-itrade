import { MARKETING_OPTIONS, validateMarketingDraft } from "./model";
import type { SavedMarketingTask } from "./marketing-tasks-api";
import type { MarketingGeneration, MarketingGenerationApi, MarketingGenerationDetail, MarketingGenerationPage, MarketingResultExport, MarketingResultVersion } from "./marketing-generation-api";
import type { MarketingOutputRepresentation } from "../marketing-output/render";

export type MarketingGenerationState = Readonly<{
  page: MarketingGenerationPage; detail: MarketingGenerationDetail | null; language: string;
  selectedRevision: number | null; editor: string; dirty: boolean; pendingSelection: string | null;
  pending: "list" | "detail" | "generate" | "refresh" | "save" | "export" | null;
  listStatus: "loading" | "ready" | "error"; error: string | null; notice: string | null;
  uncertainRequest: boolean; conflict: boolean;
}>;
type Options = {
  api: MarketingGenerationApi; task: SavedMarketingTask; canOperate: boolean; canExport: boolean;
  executeAllowed?: boolean; readRunAllowed?: boolean;
  /** Read-only channel surfaces may only use the newest successful current-source result. */
  currentResultOnly?: boolean;
  onExport?: (value: MarketingResultExport) => void | Promise<void>;
  onOutputExport?: (value: MarketingResultExport, representation: MarketingOutputRepresentation) => void | Promise<void>;
  requestKey?: () => string;
};
const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const date = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const integer = (value: unknown, min = 1) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= 2147483646;
const invalid = () => new Error("Invalid marketing generation response");

function summary(value: MarketingGeneration, task: SavedMarketingTask) {
  if (!value || !validId(value.id) || value.recordId !== task.id || value.enterpriseId !== task.enterpriseId || !integer(value.sourceRevision)
    || typeof value.sourceIsCurrent !== "boolean" || typeof value.requestedByCurrentMember !== "boolean"
    || (value.outcomeUncertain !== undefined && typeof value.outcomeUncertain !== "boolean")
    || !(MARKETING_OPTIONS.languages as readonly string[]).includes(value.language) || !["queued", "running", "succeeded", "failed"].includes(value.status)
    || !integer(value.resultRevision, 0) || !(value.runId === null || validId(value.runId)) || value.promptVersion !== "itrade-marketing-copy/v1"
    || ![null, "MODEL_FAILED"].includes(value.errorCode) || !date(value.createdAt) || !date(value.updatedAt)
    || (value.status === "succeeded" ? value.resultRevision < 1 || !value.runId : value.resultRevision !== 0)
    || (value.status === "failed" ? value.errorCode !== "MODEL_FAILED" || !value.runId : value.errorCode !== null)
    || (value.status === "running" && !value.runId)) throw invalid();
  return value;
}
function version(value: MarketingResultVersion, runId: string | null) {
  if (!value || !integer(value.revision) || typeof value.text !== "string" || !value.text.trim() || value.text.length > 20000
    || value.origin !== (value.revision === 1 ? "generated" : "edited") || !validId(value.actorMemberId) || !runId || value.runId !== runId
    || value.promptVersion !== "itrade-marketing-copy/v1" || !date(value.createdAt)) throw invalid();
  return value;
}
function detail(value: MarketingGenerationDetail, task: SavedMarketingTask, id?: string) {
  const row = summary(value?.generation, task);
  if ((id && row.id !== id) || !Array.isArray(value.versions) || value.versions.length > 1000
    || value.versions.length !== row.resultRevision || new Set(value.versions.map(v => v.revision)).size !== value.versions.length) throw invalid();
  value.versions.forEach(v => { version(v, row.runId); if (v.revision > row.resultRevision) throw invalid(); });
  return value;
}
export function marketingGenerationFailure(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && error.code === "UI_RESPONSE_STALE") return "会话正在重新核验，本次操作已取消，请重试。审阅输入已保留。";
  if (error && typeof error === "object" && "code" in error && error.code === "UI_CLIPBOARD_UNAVAILABLE") return "复制未完成，请允许浏览器访问剪贴板，或下载渠道文案。";
  const status = error && typeof error === "object" && "status" in error ? error.status : 503;
  if (status === 400) return "请检查生成语言与审阅内容；生成语言必须在已保存的任务语言中。";
  if (status === 401) return "登录已失效，请重新登录后恢复已保存结果。";
  if (status === 403) return "当前账号的企业权限已失效，操作未完成；请重新核验权限。";
  if (status === 404) return "该任务或生成记录已不可访问，请刷新任务列表。";
  if (status === 410) return "这份生成记录已超过可读取期限。请保留历史记录，联系管理员核查；系统不会自动重新生成或再次计费。";
  if (status === 429) return "当前生成服务繁忙，请稍后查看本次结果；系统不会重新提交。";
  if (status === 409) return "源任务、结果版本或请求绑定已变化，操作未完成。请留存审阅输入，重新载入已保存的任务与结果后核对；旧结果仍归原源版本。";
  return "暂时无法完成操作。生成请求的执行情况可能尚未确认，请刷新历史或使用原请求重试；审阅输入已保留。";
}

/** Only UI state. Server history is the recovery source; there is no browser persistence or AI simulation. */
export function createMarketingGenerationController(options: Options) {
  const { api, task, canOperate, canExport } = options;
  let executeAllowed = options.executeAllowed !== false, readRunAllowed = options.readRunAllowed !== false;
  let state: MarketingGenerationState = { page: { items: [], total: 0, page: 1, pageSize: 20 }, detail: null,
    language: task.draft.languages[0] ?? "", selectedRevision: null, editor: "", dirty: false, pendingSelection: null,
    pending: null, listStatus: "loading", error: null, notice: null, uncertainRequest: false, conflict: false };
  let disposed = false, generation = 0;
  let abort: AbortController | null = null;
  let retryKey: string | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<MarketingGenerationState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  function begin(pending: MarketingGenerationState["pending"]) {
    const current = ++generation; abort?.abort(); abort = new AbortController();
    set({ pending, error: null, notice: null });
    return { signal: abort.signal, active: () => !disposed && current === generation };
  }
  function accept(value: MarketingGenerationDetail) {
    if (options.currentResultOnly && !isCurrentResult(value.generation)) throw invalid();
    retryKey = null;
    const latest = value.versions.find(v => v.revision === value.generation.resultRevision);
    set({ detail: value, selectedRevision: latest?.revision ?? null, editor: latest?.text ?? "", dirty: false,
      uncertainRequest: false, conflict: false, page: { ...state.page,
        items: state.page.items.map(item => item.id === value.generation.id ? value.generation : item) } });
  }
  function isCurrentResult(row: MarketingGeneration) {
    return row.sourceRevision === task.revision && row.sourceIsCurrent && row.status === "succeeded" && !row.outcomeUncertain;
  }
  function failure(error: unknown) {
    const conflict = !!error && typeof error === "object" && "status" in error && error.status === 409;
    const denied = !!error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status));
    if (denied) {
      retryKey = null;
      set({ detail: null, editor: "", dirty: false, selectedRevision: null, pendingSelection: null, uncertainRequest: false,
        page: { items: [], total: 0, page: 1, pageSize: 20 } });
    }
    set({ error: marketingGenerationFailure(error), ...(conflict ? { conflict: true } : {}) });
  }
  async function page(pageNumber: number, signal: AbortSignal) {
    const value = await api.list(task.enterpriseId, task.id, pageNumber, signal);
    if (!value || value.page !== pageNumber || value.pageSize !== 20 || !integer(value.total, 0) || !Array.isArray(value.items)
      || value.items.length > 20 || value.items.length > value.total || new Set(value.items.map(v => v.id)).size !== value.items.length) throw invalid();
    value.items.forEach(item => summary(item, task)); return value;
  }
  async function load(id: string) {
    const op = begin("detail");
    try { const value = detail(await api.detail(task.enterpriseId, task.id, id, op.signal), task, id); if (op.active()) accept(value); }
    catch (error) { if (op.active()) failure(error); }
    finally { if (op.active()) set({ pending: null }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async start() {
      disposed = false;
      const op = begin("list"); let id: string | null = null;
      if (options.currentResultOnly) set({ detail: null, selectedRevision: null, editor: "", conflict: false, listStatus: "loading" });
      try {
        let result = await page(1, op.signal);
        if (options.currentResultOnly) {
          while (op.active()) {
            id = result.items.find(isCurrentResult)?.id ?? null;
            if (id || result.page * result.pageSize >= result.total || !result.items.length) break;
            result = await page(result.page + 1, op.signal);
          }
        } else id = result.items[0]?.id ?? null;
        if (op.active()) set({ page: result, listStatus: "ready" });
      }
      catch (error) { if (op.active()) { set({ listStatus: "error" }); failure(error); } }
      finally { if (op.active()) set({ pending: null }); }
      if (op.active() && id) await load(id);
    },
    dispose() {
      disposed = true; generation++; abort?.abort(); retryKey = null;
      set({ page: { items: [], total: 0, page: 1, pageSize: 20 }, detail: null, editor: "", dirty: false,
        selectedRevision: null, pendingSelection: null, pending: null, error: null, notice: null,
        uncertainRequest: false, conflict: false, listStatus: "loading" });
    },
    language(value: string) {
      if (!disposed && !state.pending && !state.uncertainRequest && canOperate && task.draft.languages.includes(value)) set({ language: value });
    },
    setModelPermissions(execute: boolean, read: boolean) { executeAllowed = execute; readRunAllowed = read; },
    edit(text: string) {
      const row = state.detail?.generation;
      if (disposed || state.pending || !canOperate || !row?.requestedByCurrentMember || !row.sourceIsCurrent || row.status !== "succeeded"
        || state.selectedRevision !== row.resultRevision || text.length > 20000) return;
      const original = state.detail?.versions.find(v => v.revision === row.resultRevision)?.text ?? "";
      set({ editor: text, dirty: text !== original, notice: null });
    },
    selectRevision(revision: number) {
      if (disposed || state.pending || state.dirty) return;
      const value = state.detail?.versions.find(v => v.revision === revision);
      if (value) set({ selectedRevision: revision, editor: value.text });
    },
    async choose(id: string) {
      if (disposed || state.pending || !state.page.items.some(v => v.id === id)) return;
      if (state.dirty) { set({ pendingSelection: id }); return; }
      await load(id);
    },
    async reloadDetail() {
      const id = state.detail?.generation.id;
      if (disposed || state.pending || !id) return;
      if (state.dirty) { set({ pendingSelection: id }); return; }
      await load(id);
    },
    cancelSelection() { if (!state.pending) set({ pendingSelection: null }); },
    async confirmSelection() {
      if (disposed || state.pending || !state.pendingSelection) return;
      const id = state.pendingSelection; set({ pendingSelection: null }); await load(id);
    },
    async refreshList(pageNumber = state.page.page) {
      if (disposed || state.pending || !integer(pageNumber) || pageNumber > 1000000) return;
      const op = begin("list"); set({ listStatus: "loading" });
      try { const result = await page(pageNumber, op.signal); if (op.active()) set({ page: result, listStatus: "ready" }); }
      catch (error) { if (op.active()) { set({ listStatus: "error" }); failure(error); } }
      finally { if (op.active()) set({ pending: null }); }
    },
    async generate() {
      if (disposed || state.pending || state.dirty || !canOperate || !executeAllowed || state.conflict || !task.draft.languages.includes(state.language)) return;
      if (!state.uncertainRequest && state.detail && (state.detail.generation.outcomeUncertain || ["queued", "running"].includes(state.detail.generation.status))) return;
      retryKey ??= (options.requestKey ?? (() => crypto.randomUUID()))();
      const op = begin("generate");
      try {
        const value = detail(await api.submit(task.id, { enterpriseId: task.enterpriseId, expectedSourceRevision: task.revision,
          requestKey: retryKey, language: state.language }, op.signal), task);
        if (value.generation.sourceRevision !== task.revision || value.generation.language !== state.language || !value.generation.requestedByCurrentMember) throw invalid();
        if (!op.active()) return;
        retryKey = null; accept(value);
        set({ notice: value.generation.status === "succeeded" ? "生成结果已保存，可审阅后另存结果版本。"
            : value.generation.outcomeUncertain ? "原模型结果不确定，费用可能已经发生。原请求已保留；请核查后再确认是否新建调用。"
              : value.generation.status === "failed" ? "本次生成未完成，历史记录已保留。" : "正在等待本次文案，结果会自动更新。" });
        try {
          const history = await page(1, op.signal);
          if (op.active()) set({ page: history, listStatus: "ready" });
        } catch (error) {
          if (op.active()) {
            const denied = !!error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status));
            set({ listStatus: "error" });
            if (denied) failure(error);
            else set({ error: "生成请求已保存，但历史列表暂时无法刷新；请重试读取历史。" });
          }
        }
      } catch (error) { if (op.active()) { set({ uncertainRequest: true }); failure(error); } }
      finally { if (op.active()) set({ pending: null }); }
    },
    async refresh(automatic = false) {
      const row = state.detail?.generation;
      if (disposed || state.pending || !canOperate || !readRunAllowed || !row?.requestedByCurrentMember || !row.sourceIsCurrent || state.dirty || state.conflict) return;
      if (automatic && (!row.runId || row.outcomeUncertain || !["queued", "running"].includes(row.status) || state.error || state.uncertainRequest || state.pendingSelection)) return;
      const op = begin("refresh");
      try {
        const value = detail(await api.refresh(task.enterpriseId, task.id, row.id, op.signal), task, row.id);
        if (value.generation.sourceRevision !== row.sourceRevision || value.generation.language !== row.language
          || value.generation.requestedByCurrentMember !== row.requestedByCurrentMember || row.runId && value.generation.runId !== row.runId) throw invalid();
        if (op.active()) accept(value);
      }
      catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async save() {
      const row = state.detail?.generation;
      if (disposed || state.pending || !canOperate || !state.dirty || !state.editor.trim() || !row?.requestedByCurrentMember || !row.sourceIsCurrent
        || row.status !== "succeeded" || state.conflict || state.selectedRevision !== row.resultRevision) return;
      const op = begin("save");
      try {
        const value = detail(await api.save(task.id, row.id, { enterpriseId: task.enterpriseId,
          expectedResultRevision: row.resultRevision, text: state.editor }, op.signal), task, row.id);
        if (value.generation.resultRevision !== row.resultRevision + 1 || value.generation.sourceRevision !== row.sourceRevision
          || value.versions.find(v => v.revision === value.generation.resultRevision)?.text !== state.editor.trim()) throw invalid();
        if (op.active()) { accept(value); set({ notice: `已保存结果版本 ${value.generation.resultRevision}。` }); }
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async exportSelected(representation?: MarketingOutputRepresentation) {
      const row = state.detail?.generation, revision = state.selectedRevision;
      if (disposed || state.pending || !canExport || (representation ? !options.onOutputExport : !options.onExport) || !row || revision === null
        || options.currentResultOnly && (state.conflict || !!state.error || !isCurrentResult(row) || revision !== row.resultRevision)) return;
      const op = begin("export");
      try {
        const value = await api.exportVersion(task.enterpriseId, task.id, row.id, revision, op.signal);
        if (value?.format !== "ai-itrade-marketing-result/v1" || !date(value.exportedAt) || summary(value.generation, task).id !== row.id
          || value.generation.sourceRevision !== row.sourceRevision || value.source?.revision !== row.sourceRevision || !value.source.draft
          || Object.keys(validateMarketingDraft(value.source.draft, [task.enterpriseId])).length
          || version(value.version, row.runId).revision !== revision || value.version.revision > value.generation.resultRevision
          || value.version.text !== state.detail?.versions.find(v => v.revision === revision)?.text) throw invalid();
        if (options.currentResultOnly && (!isCurrentResult(value.generation) || value.generation.resultRevision !== revision
          || value.generation.runId !== row.runId || value.generation.language !== row.language))
          throw Object.assign(invalid(), { status: 409 });
        if (!op.active()) return;
        if (representation) await options.onOutputExport!(value, representation);
        else await options.onExport!(value);
        if (op.active()) set({ notice: `${typeof representation === "object" && representation.action === "copy" ? "已复制" : "已导出"}已保存结果版本 ${revision}；未保存输入不包含在导出中。` });
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
  };
  return controller;
}
export type MarketingGenerationController = ReturnType<typeof createMarketingGenerationController>;
