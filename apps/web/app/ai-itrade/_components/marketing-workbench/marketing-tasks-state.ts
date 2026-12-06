import { sameMarketingInput, validateMarketingDraft } from "./model";
import type { MarketingDraft, MarketingStep } from "./types";
import type { MarketingTaskPage, MarketingTaskSnapshot, MarketingTasksApi, SavedMarketingTask, SavedMarketingVersion } from "./marketing-tasks-api";

export type MarketingTasksState = Readonly<{
  draft: MarketingDraft; step: MarketingStep; task: SavedMarketingTask | null;
  page: MarketingTaskPage; versions: readonly SavedMarketingVersion[]; selectedRevision: number | null;
  pending: "list" | "detail" | "save" | "export" | "versions" | null;
  listStatus: "loading" | "ready" | "error"; error: string | null; notice: string | null;
  dirty: boolean; pendingSelection: { id: string | null } | null;
}>;
export type MarketingTasksControllerOptions = {
  api: MarketingTasksApi; enterpriseId: string; canOperate: boolean; canExport: boolean;
  initialTaskId?: string | null;
  defaultBusinessLanguage?: string;
  onExport?: (snapshot: MarketingTaskSnapshot) => void | Promise<void>;
};

const languageLabels: Readonly<Record<string, string>> = { zh: "中文", en: "英语", id: "印尼语", th: "泰语", vi: "越南语" };
const emptyDraft = (enterpriseId: string, language?: string): MarketingDraft => ({ enterpriseId, product: "", markets: [], countries: [], languages: language ? [language] : [], goal: "" });
const copyDraft = (draft: MarketingDraft): MarketingDraft => structuredClone(draft);
const validDate = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
function validInput(draft: MarketingDraft, enterpriseId: string, step: number) {
  return !!draft && typeof draft.product === "string" && Array.isArray(draft.markets) && Array.isArray(draft.countries) && Array.isArray(draft.languages) &&
    !Object.keys(validateMarketingDraft(draft, [enterpriseId])).length && [1, 2, 3, 4].includes(step);
}
function checkedTask(task: SavedMarketingTask, enterpriseId: string): SavedMarketingTask {
  if (!task || task.enterpriseId !== enterpriseId || !/^[A-Za-z0-9_-]{1,128}$/.test(task.id) || typeof task.ownerMemberId !== "string" ||
      !Number.isInteger(task.revision) || task.revision < 1 || typeof task.synthetic !== "boolean" ||
      !validDate(task.createdAt) || !validDate(task.updatedAt) || !validInput(task.draft, enterpriseId, task.step)) throw new Error("Invalid marketing task response");
  return { ...task, draft: copyDraft(task.draft) };
}
function checkedVersions(versions: readonly SavedMarketingVersion[], enterpriseId: string) {
  if (!Array.isArray(versions) || versions.length > 1000 || new Set(versions.map(v => v.revision)).size !== versions.length ||
      versions.some(v => !Number.isInteger(v.revision) || v.revision < 1 || typeof v.actorMemberId !== "string" ||
        !validDate(v.createdAt) || !validInput(v.draft, enterpriseId, v.step))) throw new Error("Invalid marketing task response");
  return versions.map(v => ({ ...v, draft: copyDraft(v.draft) }));
}
/** Only fixed messages: never put response bodies or exception messages in the page. */
export function marketingTaskFailure(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && error.code === "UI_RESPONSE_STALE") return "本次导出因会话重新核验而取消，请重试。当前输入已保留。";
  const status = error && typeof error === "object" && "status" in error ? error.status : 503;
  if (status === 400) return "请检查营销任务输入后重试，当前输入已保留。";
  if (status === 401) return "登录已失效，请重新登录；当前页面输入已保留，尚未保存的内容请先留存。";
  if (status === 403) return "当前账号无权执行此企业的操作，当前输入已保留。";
  if (status === 404) return "任务已不存在或不可访问，当前输入已保留。";
  if (status === 409) return "任务已被更新，保存未完成，当前输入已保留；请先留存输入，再载入最新保存版本核对。";
  return "暂时无法完成营销任务操作，当前输入已保留，请重试。";
}

/** In-memory interaction owner only. Persistence/recovery always calls the injected server API. */
export function createMarketingTasksController(options: MarketingTasksControllerOptions) {
  const { api, enterpriseId, canOperate, canExport } = options;
  let preferredLanguage = options.defaultBusinessLanguage ? languageLabels[options.defaultBusinessLanguage] : undefined;
  let state: MarketingTasksState = { draft: emptyDraft(enterpriseId, preferredLanguage), step: 1, task: null,
    page: { items: [], total: 0, page: 1, pageSize: 20 }, versions: [], selectedRevision: null,
    pending: null, listStatus: "loading", error: null, notice: null, dirty: false, pendingSelection: null };
  const listeners = new Set<() => void>();
  let generation = 0;
  let disposed = false;
  let abort: AbortController | undefined;
  const set = (patch: Partial<MarketingTasksState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const begin = (pending: NonNullable<MarketingTasksState["pending"]>) => {
    abort?.abort(); abort = new AbortController();
    const current = ++generation;
    set({ pending, error: null, notice: null });
    return { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]), active: () => !disposed && generation === current };
  };
  async function fetchPage(page: number, signal: AbortSignal): Promise<MarketingTaskPage> {
    const result = await api.list(enterpriseId, page, state.page.pageSize, signal);
    if (!result || !Array.isArray(result.items) || !Number.isInteger(result.total) || result.total < 0 ||
        result.page !== page || result.pageSize !== state.page.pageSize || result.items.length > result.pageSize) throw new Error("Invalid marketing task response");
    return { ...result, items: result.items.map(task => checkedTask(task, enterpriseId)) };
  }
  async function history(task: SavedMarketingTask, operation: ReturnType<typeof begin>) {
    try {
      const versions = checkedVersions(await api.versions(enterpriseId, task.id, operation.signal), enterpriseId);
      if (!versions.some(version => version.revision === task.revision)) throw new Error("Invalid marketing task response");
      if (operation.active()) set({ versions, selectedRevision: task.revision });
    } catch {
      if (operation.active()) set({ error: "已载入任务，保存版本记录暂时无法加载，请重试版本记录。" });
    }
  }
  async function load(id: string | null) {
    if (disposed || state.pending) return;
    if (id === null) {
      if (!canOperate) return;
      set({ task: null, draft: emptyDraft(enterpriseId, preferredLanguage), step: 1, versions: [], selectedRevision: null,
        dirty: false, pendingSelection: null, error: null, notice: "已开始新任务，填写后保存。" });
      return;
    }
    const operation = begin("detail");
    try {
      const task = checkedTask(await api.detail(enterpriseId, id, operation.signal), enterpriseId);
      if (task.id !== id) throw new Error("Invalid marketing task response");
      if (!operation.active()) return;
      set({ task, draft: copyDraft(task.draft), step: task.step, dirty: false, pendingSelection: null,
        versions: [], selectedRevision: null, notice: `已载入保存版本 ${task.revision}。` });
      await history(task, operation);
    } catch (error) { if (operation.active()) set({ error: marketingTaskFailure(error) }); }
    finally { if (operation.active()) set({ pending: null }); }
  }

  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async start() {
      disposed = false;
      const operation = begin("list");
      set({ listStatus: "loading" });
      let id: string | null = null;
      try {
        const page = await fetchPage(1, operation.signal);
        if (!operation.active()) return;
        set({ page, listStatus: "ready" });
        id = options.initialTaskId ?? page.items[0]?.id ?? null;
      } catch (error) {
        if (operation.active()) set({ listStatus: "error", error: marketingTaskFailure(error) });
      } finally { if (operation.active()) set({ pending: null }); }
      if (operation.active() && id) await load(id);
    },
    dispose() { disposed = true; generation++; abort?.abort(); },
    setDefaultBusinessLanguage(code?: string) {
      const label = code ? languageLabels[code] : undefined;
      if (!label || label === preferredLanguage) return;
      preferredLanguage = label;
      // Saved tasks and every manual draft field/array/order remain authoritative.
      if (!disposed && !state.task && !state.dirty) set({ draft: { ...state.draft, languages: [label] } });
    },
    changeDraft(draft: MarketingDraft) {
      if (disposed || state.pending || !canOperate || draft.enterpriseId !== enterpriseId) return;
      const next = copyDraft(draft);
      set({ draft: next, dirty: !state.task || !sameMarketingInput(next, state.task.draft), notice: null });
    },
    changeStep(step: MarketingStep) {
      if (disposed || state.pending || ![1, 2, 3, 4].includes(step)) return;
      set({ step, notice: null });
    },
    async chooseTask(id: string | null) {
      if (disposed || state.pending || (id === null && !canOperate)) return;
      if (state.dirty) { set({ pendingSelection: { id }, notice: null }); return; }
      await load(id);
    },
    async confirmSelection() {
      if (disposed || state.pending || !state.pendingSelection) return;
      const id = state.pendingSelection.id;
      set({ pendingSelection: null });
      await load(id);
    },
    cancelSelection() { if (!state.pending) set({ pendingSelection: null }); },
    async refreshList(page = state.page.page) {
      if (disposed || state.pending || !Number.isInteger(page) || page < 1 || page > 1000000) return;
      const operation = begin("list");
      set({ listStatus: "loading" });
      try {
        const result = await fetchPage(page, operation.signal);
        if (operation.active()) set({ page: result, listStatus: "ready" });
      } catch (error) { if (operation.active()) set({ listStatus: "error", error: marketingTaskFailure(error) }); }
      finally { if (operation.active()) set({ pending: null }); }
    },
    async save() {
      if (disposed || state.pending || !canOperate || !validInput(state.draft, enterpriseId, state.step)) return;
      const previous = state.task;
      if (previous && sameMarketingInput(state.draft, previous.draft)) {
        set({ dirty: false, error: null, notice: `已保存，版本 ${previous.revision}。没有新的内容修改。` });
        return;
      }
      const body = { enterpriseId, draft: copyDraft(state.draft), step: state.step };
      const operation = begin("save");
      try {
        const task = checkedTask(await (previous ? api.update(previous.id, { ...body, expectedRevision: previous.revision }, operation.signal) : api.create(body, operation.signal)), enterpriseId);
        if (!sameMarketingInput(task.draft, body.draft) || task.step !== body.step) throw new Error("Invalid marketing task response");
        if ((previous && (task.id !== previous.id || task.revision !== previous.revision + 1)) || (!previous && task.revision !== 1)) throw new Error("Invalid marketing task response");
        if (!operation.active()) return;
        const items = state.page.items.filter(item => item.id !== task.id);
        if (state.page.page === 1 || state.page.items.some(item => item.id === task.id)) items.unshift(task);
        set({ task, draft: copyDraft(task.draft), step: task.step, dirty: false, versions: [], selectedRevision: null,
          page: { ...state.page, items: items.slice(0, state.page.pageSize), total: state.page.total + (previous ? 0 : 1) },
          notice: `已保存，版本 ${task.revision}。` });
        await history(task, operation);
      } catch (error) { if (operation.active()) set({ error: marketingTaskFailure(error) }); }
      finally { if (operation.active()) set({ pending: null }); }
    },
    selectVersion(revision: number) {
      if (!state.pending && state.versions.some(version => version.revision === revision)) set({ selectedRevision: revision });
    },
    restoreVersion() {
      if (disposed || state.pending || !canOperate) return;
      const version = state.versions.find(value => value.revision === state.selectedRevision);
      if (!version) return;
      const dirty = !state.task || !sameMarketingInput(version.draft, state.task.draft);
      set({ draft: copyDraft(version.draft), step: version.step, dirty, error: null,
        notice: dirty ? `已将版本 ${version.revision} 的输入恢复到编辑区；保存后才会创建新版本。`
          : `已载入版本 ${version.revision}；内容与当前已保存任务相同，无需再次保存。` });
    },
    async refreshVersions() {
      if (disposed || state.pending || !state.task) return;
      const operation = begin("versions");
      try { await history(state.task, operation); }
      finally { if (operation.active()) set({ pending: null }); }
    },
    async exportSnapshot() {
      if (disposed || state.pending || !canExport || !options.onExport || !state.task) return;
      const id = state.task.id;
      const operation = begin("export");
      try {
        const result = await api.exportSnapshot(enterpriseId, id, operation.signal);
        if (result?.format !== "ai-itrade-marketing-task/v1" || !validDate(result.exportedAt) || checkedTask(result.task, enterpriseId).id !== id) throw new Error("Invalid marketing task response");
        if (!operation.active()) return;
        await options.onExport(result);
        if (operation.active()) set({ notice: `已导出已保存版本 ${result.task.revision} 的 JSON 快照。` });
      } catch (error) { if (operation.active()) set({ error: marketingTaskFailure(error) }); }
      finally { if (operation.active()) set({ pending: null }); }
    },
  };
  return controller;
}
export type MarketingTasksController = ReturnType<typeof createMarketingTasksController>;
