import type { CampaignSource } from "../../_components/campaign-workbench/campaign-api";
import { campaignSourceKey } from "../../_components/campaign-workbench/campaign-state";
import { MARKETING_OPTIONS, validateMarketingDraft } from "../../_components/marketing-workbench/model";
import type { MarketingTaskPage, MarketingTasksApi, SavedMarketingTask } from "../../_components/marketing-workbench/marketing-tasks-api";
import type { MarketingGeneration, MarketingGenerationApi, MarketingGenerationDetail, MarketingGenerationPage } from "../../_components/marketing-workbench/marketing-generation-api";

export type CampaignSourcesState = Readonly<{
  tasks: MarketingTaskPage; task: SavedMarketingTask | null; tasksLoaded: boolean;
  generations: MarketingGenerationPage; detail: MarketingGenerationDetail | null;
  selectedRevision: number | null; sources: readonly CampaignSource[];
  pending: "tasks" | "task" | "generations" | "detail" | null;
  error: string | null;
}>;
type Options = {
  enterprise: { id: string; synthetic: boolean }; canView: boolean;
  tasksApi: MarketingTasksApi; generationApi: MarketingGenerationApi;
  taskScope?: { id: string; revision: number };
};
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const integer = (value: unknown, min = 1) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= 2147483646;
const date = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const invalid = () => new Error("Invalid campaign source response");
const empty = (): CampaignSourcesState => ({ tasks: { items: [], total: 0, page: 1, pageSize: 20 }, task: null, tasksLoaded: false,
  generations: { items: [], total: 0, page: 1, pageSize: 20 }, detail: null, selectedRevision: null, sources: [], pending: null, error: null });

function checkedTask(task: SavedMarketingTask, enterpriseId: string) {
  const draft = task?.draft;
  if (!task || !id(task.id) || task.enterpriseId !== enterpriseId || !id(task.ownerMemberId) || !integer(task.revision)
    || typeof task.synthetic !== "boolean" || !date(task.createdAt) || !date(task.updatedAt) || ![1, 2, 3, 4].includes(task.step)
    || !draft || typeof draft.product !== "string" || !Array.isArray(draft.markets) || !Array.isArray(draft.countries) || !Array.isArray(draft.languages)
    || Object.keys(validateMarketingDraft(draft, [enterpriseId])).length) throw invalid();
  return task;
}
function checkedGeneration(row: MarketingGeneration, task: SavedMarketingTask) {
  if (!row || !id(row.id) || row.enterpriseId !== task.enterpriseId || row.recordId !== task.id || !integer(row.sourceRevision)
    || typeof row.sourceIsCurrent !== "boolean" || typeof row.requestedByCurrentMember !== "boolean"
    || (row.outcomeUncertain !== undefined && typeof row.outcomeUncertain !== "boolean")
    || !(MARKETING_OPTIONS.languages as readonly string[]).includes(row.language) || !["queued", "running", "succeeded", "failed"].includes(row.status)
    || !integer(row.resultRevision, 0) || row.resultRevision > 1000 || !(row.runId === null || id(row.runId))
    || row.promptVersion !== "itrade-marketing-copy/v1" || !date(row.createdAt) || !date(row.updatedAt)
    || (row.status === "succeeded" ? row.resultRevision < 1 || !row.runId : row.resultRevision !== 0)
    || (row.status === "failed" ? row.errorCode !== "MODEL_FAILED" || !row.runId : row.errorCode !== null)
    || (row.status === "running" && !row.runId)) throw invalid();
  return row;
}
function checkedDetail(value: MarketingGenerationDetail, task: SavedMarketingTask, generationId: string) {
  const row = checkedGeneration(value?.generation, task);
  if (row.id !== generationId || !Array.isArray(value.versions) || value.versions.length !== row.resultRevision
    || new Set(value.versions.map(v => v.revision)).size !== value.versions.length) throw invalid();
  for (const version of value.versions) {
    if (!integer(version.revision) || version.revision > row.resultRevision || typeof version.text !== "string" || !version.text.trim() || version.text.length > 20000
      || version.origin !== (version.revision === 1 ? "generated" : "edited") || !id(version.actorMemberId) || version.runId !== row.runId
      || version.promptVersion !== row.promptVersion || !date(version.createdAt)) throw invalid();
  }
  return value;
}
function checkedPage<T extends { id: string }>(value: { items: readonly T[]; total: number; page: number; pageSize: number }, page: number, check: (item: T) => T) {
  if (!value || value.page !== page || value.pageSize !== 20 || !integer(value.total, 0) || !Array.isArray(value.items)
    || value.items.length > 20 || value.items.length > value.total || new Set(value.items.map(item => item.id)).size !== value.items.length) throw invalid();
  value.items.forEach(check);
  return value;
}
function failure(error: unknown) {
  // Cancellation is never evidence that the current session was denied. The root port owns revalidation.
  if (error && typeof error === "object" && ("name" in error && error.name === "AbortError" || "code" in error && error.code === "UI_RESPONSE_STALE")) {
    return "来源读取已取消，请重试；活动输入已保留。";
  }
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 503;
  if (status === 401 || status === 403) return "来源权限正在重新核验，请稍后重试；活动输入已保留。";
  if (status === 404) return "任务或结果已不存在或无权访问，请重试来源读取；活动输入已保留。";
  return "来源暂时无法读取，请重试；活动输入已保留。";
}

/** Read-only selection, using only the root's scoped/fenced ports. No model, persistence or session owner here. */
export function createCampaignSourcesController(options: Options) {
  let tasksApi = options.tasksApi, generationApi = options.generationApi, canView = options.canView;
  let state = empty(), disposed = false, epoch = 0, abort: AbortController | null = null;
  let retry: (() => Promise<void>) | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<CampaignSourcesState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const reset = () => { epoch++; abort?.abort(); retry = null; set(empty()); };
  async function run(pending: NonNullable<CampaignSourcesState["pending"]>, again: () => Promise<void>, call: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (disposed || !canView || state.pending) return;
    const token = ++epoch; abort?.abort(); abort = new AbortController();
    const active = () => !disposed && canView && token === epoch;
    set({ pending, error: null });
    try { await call(abort.signal, active); if (active()) retry = null; }
    catch (error) { if (active()) { retry = again; set({ error: failure(error) }); } }
    finally { if (active()) set({ pending: null }); }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async start() {
      disposed = false; await controller.loadTasks(1);
      if (options.taskScope && !state.error) await controller.chooseTask(options.taskScope.id);
    },
    dispose() { disposed = true; reset(); },
    setPorts(nextTasks: MarketingTasksApi, nextGeneration: MarketingGenerationApi) {
      if (nextTasks === tasksApi && nextGeneration === generationApi) return;
      tasksApi = nextTasks; generationApi = nextGeneration; reset();
      if (!disposed && canView) void controller.loadTasks(1);
    },
    setView(view: boolean) {
      if (view === canView) return;
      canView = view; reset(); if (view && !disposed) void controller.loadTasks(1);
    },
    loadTasks(page = state.tasks.page): Promise<void> {
      if (!integer(page) || page > 1000000) return Promise.resolve();
      return run("tasks", () => controller.loadTasks(page), async (signal, active) => {
        if (options.taskScope) {
          const task = checkedTask(await tasksApi.detail(options.enterprise.id, options.taskScope.id, signal), options.enterprise.id);
          if (task.id !== options.taskScope.id || task.revision !== options.taskScope.revision) throw invalid();
          if (active()) set({ tasks: { items: [task], total: 1, page: 1, pageSize: 20 }, tasksLoaded: true });
          return;
        }
        const value = checkedPage(await tasksApi.list(options.enterprise.id, page, 20, signal), page, row => checkedTask(row, options.enterprise.id));
        if (active()) set({ tasks: value, tasksLoaded: true });
      });
    },
    chooseTask(taskId: string): Promise<void> {
      if (!state.tasks.items.some(task => task.id === taskId)) return Promise.resolve();
      return run("task", () => controller.chooseTask(taskId), async (signal, active) => {
        const task = checkedTask(await tasksApi.detail(options.enterprise.id, taskId, signal), options.enterprise.id);
        if (task.id !== taskId) throw invalid();
        if (options.taskScope && (task.id !== options.taskScope.id || task.revision !== options.taskScope.revision)) throw invalid();
        if (!active()) return;
        const page = checkedPage(await generationApi.list(options.enterprise.id, task.id, 1, signal), 1, row => checkedGeneration(row, task));
        if (active()) set({ task, generations: page, detail: null, selectedRevision: null });
      });
    },
    loadGenerations(page = state.generations.page): Promise<void> {
      const task = state.task;
      if (!task || !integer(page) || page > 1000000) return Promise.resolve();
      return run("generations", () => controller.loadGenerations(page), async (signal, active) => {
        const value = checkedPage(await generationApi.list(options.enterprise.id, task.id, page, signal), page, row => checkedGeneration(row, task));
        if (active()) set({ generations: value });
      });
    },
    chooseGeneration(generationId: string): Promise<void> {
      const task = state.task;
      if (!task || !state.generations.items.some(row => row.id === generationId)) return Promise.resolve();
      return run("detail", () => controller.chooseGeneration(generationId), async (signal, active) => {
        const value = checkedDetail(await generationApi.detail(options.enterprise.id, task.id, generationId, signal), task, generationId);
        if (active()) set({ detail: value, selectedRevision: null });
      });
    },
    selectRevision(revision: number) {
      if (disposed || !canView || state.pending || state.detail?.generation.status !== "succeeded") return;
      if (state.detail.versions.some(version => version.revision === revision)) set({ selectedRevision: revision });
    },
    useSelectedVersion() {
      const task = state.task, detail = state.detail, version = detail?.versions.find(v => v.revision === state.selectedRevision);
      if (disposed || !canView || state.pending || !task || !detail || detail.generation.status !== "succeeded" || !version) return;
      const source: CampaignSource = { taskId: task.id, generationId: detail.generation.id, resultRevision: version.revision,
        label: `${task.draft.product} · ${detail.generation.language} · 输入 v${detail.generation.sourceRevision}`,
        text: version.text, synthetic: options.enterprise.synthetic || task.synthetic };
      // Keep earlier chosen sources so loading another task cannot silently change a dirty campaign's binding.
      if (!state.sources.some(value => campaignSourceKey(value) === campaignSourceKey(source))) set({ sources: [...state.sources, source] });
    },
    retry() { return !disposed && canView && !state.pending && retry ? retry() : Promise.resolve(); },
  };
  return controller;
}
export type CampaignSourcesController = ReturnType<typeof createCampaignSourcesController>;
