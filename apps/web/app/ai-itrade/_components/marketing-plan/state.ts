import { boundedPlanText, planFailure, planId, sameContent, samePlanBinding, samePlanVersion, sourceKey, sourceSelector, validatePlanContent,
  validatePlanDetail, validatePlanExport, validatePlanPage, validatePlanSource, validatePlanSummary } from "./model";
import type { MarketingPlanPanelProps, PlanContent, PlanDetail, PlanPage, PlanSource, PlanSubmit } from "./types";
import { planMatchesSavedTask } from "./eligibility";

export type PlanListField = "toVerify" | "audienceHypotheses" | "contentThemes" | "nextSteps";
export type PlanState = Readonly<{
  binding: string; history: PlanPage; candidates: PlanPage<PlanSource>; selectedSources: readonly PlanSource[];
  detail: PlanDetail | null; selectedRevision: number | null; editor: PlanContent | null; dirty: boolean; conflict: boolean;
  pending: "load" | "history" | "sources" | "detail" | "submit" | "refresh" | "save" | "export" | null;
  historyStatus: "idle" | "loading" | "ready" | "error"; sourceStatus: "idle" | "loading" | "ready" | "error";
  uncertainRequest: boolean; denied: boolean; error: string | null; notice: string | null; pendingSelection: string | null;
  statusChecksPaused: boolean;
}>;
type Options = MarketingPlanPanelProps & { requestKey?: () => string };
const emptyPage = <T,>(): PlanPage<T> => ({ items: [], total: 0, page: 1, pageSize: 20 });
export function planBinding(p: MarketingPlanPanelProps): string {
  return JSON.stringify([p.sessionKey, p.enterprise?.id, p.enterprise?.canEdit, p.enterprise?.canExport, p.task?.id, p.task?.enterpriseId,
    p.task?.revision, p.rights?.canView, p.rights?.canOperate, p.rights?.canExport, p.rights?.canExecute, p.rights?.canReadRun, !!p.readOnly]);
}
const initial = (p: Options): PlanState => ({ binding: planBinding(p), history: emptyPage(), candidates: emptyPage(), selectedSources: [],
  detail: null, selectedRevision: null, editor: null, dirty: false, conflict: false, pending: null, historyStatus: "idle", sourceStatus: "idle",
  uncertainRequest: false, denied: false, error: null, notice: null, pendingSelection: null, statusChecksPaused: false });
/** Only a previously bound immutable Run may be reconciled automatically.
 * Original refresh reads that Run; an unbound/unknown request requires explicit recovery. */
export function planAutoRefreshEligible(p: MarketingPlanPanelProps, s: PlanState): boolean {
  const row = s.detail?.plan;
  return !!p.api && !!row?.runId && row.requestedByCurrentMember && planMatchesSavedTask(row, p.task)
    && (row.status === "queued" || row.status === "running") && !row.outcomeUncertain && row.capabilities.canRefresh
    && p.enterprise?.canEdit === true && p.rights.canOperate && p.rights.canExecute && p.rights.canReadRun
    && !p.readOnly && !p.sourceDirty && !p.sourceBusy && !s.pending && !s.denied && !s.dirty && !s.conflict
    && !s.uncertainRequest && !s.pendingSelection && !s.error && !s.statusChecksPaused;
}
const statusOf = (e: unknown) => e && typeof e === "object" && "status" in e ? e.status : null;
/** One explanation for the view and controller; historical task requests never change their original binding. */
export function planGenerationBlockReason(p: MarketingPlanPanelProps, s: PlanState): string | null {
  if (!p.api || !p.task || !p.enterprise || !p.sessionKey || !p.rights?.canView || s.denied) return "当前任务或资料访问资格已变化，请重新登录或选择有权访问的任务。";
  if (s.pending) return s.pending === "submit" ? "方案正在生成，请等待结果；请勿重复提交。" : "正在读取或保存资料，请稍候再生成。";
  if (s.pendingSelection) return "请先选择保留当前输入，或放弃输入并载入所选方案。";
  if (!p.enterprise.canEdit || !p.rights.canOperate || p.readOnly) return "当前任务为只读；请由具有此企业任务操作权限的成员生成方案。";
  if (!p.rights.canExecute) return "当前账号没有 AI 生成权限，请联系企业管理员确认授权。";
  if (p.sourceBusy) return "任务正在保存或切换，请等待完成。";
  if (p.sourceDirty) return "任务信息有未保存修改，请先点击下方“保存任务”，再选择资料生成。";
  if (s.dirty) return "方案有未保存的审阅内容，请先保存为新版本，或重新载入已保存版本。";
  if (s.conflict) return "方案版本发生冲突，请先留存输入并重新载入方案；若尚未生成，可重新选择资料后继续。";
  const row = s.detail?.plan;
  if (!s.uncertainRequest && (row?.outcomeUncertain || row && planMatchesSavedTask(row, p.task) && (row.status === "queued" || row.status === "running"))) {
    return row?.outcomeUncertain ? "上次生成结果尚未确认，费用可能已发生，请先查看本次生成结果，不要另开请求。"
      : !row?.runId ? "这份方案尚未确认开始生成。请到 2.4 点击“恢复此方案请求”，继续原请求，不要重复新建方案。"
        : "当前任务已有方案等待执行或正在生成，请先点击“查看本次生成结果”。";
  }
  if (!s.uncertainRequest && !s.selectedSources.length) return s.sourceStatus === "error" ? "资料列表读取失败，请点击“刷新资料列表”，再勾选 1–3 份资料。" : s.sourceStatus === "ready" && !s.candidates.total ? "没有可用资料。请先到“RAG 知识检索”保存产品或市场资料，返回后刷新资料列表。" : "还未选择资料。请在下方勾选 1–3 份产品或市场资料，再点击生成。";
  return null;
}
/** Ephemeral interaction owner. No browser persistence, model execution, authorization or source-body owner. */
export function createMarketingPlanController(initialOptions: Options) {
  let options = initialOptions, state = initial(options), disposed = false, sequence = 0;
  let abort: AbortController | null = null, retry: PlanSubmit | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<PlanState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const available = () => !disposed && !state.denied && !!options.api && !!options.sessionKey && !!options.enterprise && !!options.task
    && planId(options.task.id) && planId(options.enterprise.id) && options.task.enterpriseId === options.enterprise.id
    && Number.isSafeInteger(options.task.revision) && options.task.revision > 0 && options.rights?.canView === true;
  const operate = () => available() && options.enterprise?.canEdit === true && options.rights.canOperate === true && !options.readOnly;
  const scope = () => ({ enterpriseId: options.enterprise!.id, recordId: options.task!.id, taskRevision: options.task!.revision });
  function stop() { sequence++; abort?.abort(); abort = null; }
  function begin(pending: PlanState["pending"]) {
    stop(); const token = sequence; abort = new AbortController(); const signal = abort.signal;
    set({ pending, error: null, notice: null });
    return { signal, active: () => !disposed && token === sequence && !signal.aborted && state.binding === planBinding(options) };
  }
  function fail(error: unknown) {
    const status = statusOf(error);
    if (status === 401 || status === 403 || status === 404) {
      retry = null;
      set({ ...initial(options), denied: true, error: planFailure(error) }); return;
    }
    set({ error: planFailure(error), ...(status === 409 ? { conflict: true } : {}) });
  }
  function accept(value: PlanDetail, preserveEditor = false) {
    const latest = value.versions.find(v => v.revision === value.plan.resultRevision);
    const historyItems = state.history.items.map(item => item.planId === value.plan.planId ? value.plan : item);
    set({ detail: value, history: { ...state.history, items: historyItems }, conflict: preserveEditor ? state.conflict : false,
      ...(preserveEditor ? {} : { selectedRevision: latest?.revision ?? null, editor: latest ? structuredClone(latest.content) : null, dirty: false }) });
  }
  async function load(id: string, preserveEditor = false) {
    if (!available() || !planId(id)) return;
    const op = begin("detail"), s = scope(), api = options.api!;
    try {
      const value = validatePlanDetail(await api.detail(s.enterpriseId, s.recordId, id, op.signal), s, id);
      if (op.active()) accept(value, preserveEditor);
    } catch (e) { if (op.active()) fail(e); }
    finally { if (op.active()) set({ pending: null }); }
  }
  const canEdit = () => {
    const p = state.detail?.plan;
    return operate() && !options.sourceDirty && !options.sourceBusy && !!p?.capabilities.canEdit && planMatchesSavedTask(p, options.task) && p.requestedByCurrentMember
      && p.status === "succeeded" && state.selectedRevision === p.resultRevision && !state.conflict;
  };
  function edit(content: PlanContent) {
    if (state.pending || !canEdit()) return;
    try { validatePlanContent(content, state.detail!.plan.sources, true); } catch { return; }
    const selected = state.detail!.versions.find(v => v.revision === state.selectedRevision)!;
    set({ editor: content, dirty: !sameContent(content, selected.content), notice: null });
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    bind(next: Options) {
      const changed = planBinding(next) !== state.binding || next.api !== options.api;
      options = next;
      if (changed) { stop(); retry = null; disposed = false; set(initial(next)); }
      return changed;
    },
    async start() {
      disposed = false;
      if (!available()) return;
      const op = begin("load"), s = scope(), api = options.api!;
      set({ historyStatus: "loading", sourceStatus: "loading" });
      const results = await Promise.allSettled([
        api.list(s.enterpriseId, s.recordId, 1, op.signal).then(v => validatePlanPage(v, 1, item => validatePlanSummary(item, s))),
        api.sourceCandidates(s.enterpriseId, s.recordId, 1, op.signal).then(v => validatePlanPage(v, 1, validatePlanSource)),
      ]);
      if (!op.active()) return;
      for (const [i, result] of results.entries()) {
        if (result.status === "rejected") { set(i === 0 ? { historyStatus: "error" } : { sourceStatus: "error" }); fail(result.reason); if (state.denied) break; }
        else if (i === 0) set({ history: result.value as PlanPage, historyStatus: "ready" });
        else set({ candidates: result.value as PlanPage<PlanSource>, sourceStatus: "ready" });
      }
      if (!op.active()) return;
      set({ pending: null });
      const first = state.history.items[0];
      if (first && !state.denied) await load(first.planId);
    },
    dispose() { stop(); retry = null; disposed = true; set(initial(options)); },
    cancel() {
      const wasSubmit = state.pending === "submit";
      if (!state.pending) return;
      stop(); set({ pending: null, statusChecksPaused: true, historyStatus: state.historyStatus === "loading" ? "idle" : state.historyStatus,
        sourceStatus: state.sourceStatus === "loading" ? "idle" : state.sourceStatus, ...(wasSubmit && retry ? { uncertainRequest: true } : {}),
        notice: "操作已取消，输入已保留。已发出的提交可能继续执行，请查询原请求状态。" });
    },
    async history(page = state.history.page) {
      if (!available() || state.pending || !Number.isInteger(page) || page < 1 || page > 10000) return;
      const op = begin("history"), s = scope(); set({ historyStatus: "loading" });
      try {
        const result = validatePlanPage(await options.api!.list(s.enterpriseId, s.recordId, page, op.signal), page, item => validatePlanSummary(item, s));
        if (op.active()) set({ history: result, historyStatus: "ready" });
      } catch (e) { if (op.active()) { set({ historyStatus: "error" }); fail(e); } }
      finally { if (op.active()) set({ pending: null }); }
    },
    async sources(page = state.candidates.page) {
      if (!available() || state.pending || !Number.isInteger(page) || page < 1 || page > 10000) return;
      const op = begin("sources"), s = scope(); set({ sourceStatus: "loading" });
      try {
        const result = validatePlanPage(await options.api!.sourceCandidates(s.enterpriseId, s.recordId, page, op.signal), page, validatePlanSource);
        if (op.active()) set({ candidates: result, sourceStatus: "ready" });
      } catch (e) { if (op.active()) { set({ sourceStatus: "error" }); fail(e); } }
      finally { if (op.active()) set({ pending: null }); }
    },
    selectSource(source: PlanSource, checked: boolean) {
      if (!operate() || state.pending || state.uncertainRequest) return;
      const key = sourceKey(source), selected = state.selectedSources;
      if (!checked) { set({ selectedSources: selected.filter(s => sourceKey(s) !== key), ...(!state.dirty ? { conflict: false } : {}) }); return; }
      if (!state.candidates.items.some(s => s === source) || selected.length >= 3 || selected.some(s => s.documentId === source.documentId)) return;
      set({ selectedSources: [...selected, source], ...(!state.dirty ? { conflict: false } : {}) });
    },
    async generate() {
      if (!operate() || planGenerationBlockReason(options, state)) return;
      const s = scope();
      if (!retry) {
        if (state.selectedSources.length < 1 || state.selectedSources.length > 3) return;
        let key: string;
        try { key = (options.requestKey ?? (() => globalThis.crypto.randomUUID()))(); }
        catch { set({ error: "无法创建请求标识，请重新打开任务后重试。" }); return; }
        if (!/^[A-Za-z0-9_-]{16,128}$(?![\s\S])/.test(key)) { set({ error: "无法创建请求标识，请重新打开任务后重试。" }); return; }
        retry = { enterpriseId: s.enterpriseId, expectedSourceRevision: s.taskRevision,
          sources: [...state.selectedSources].sort((a, b) => a.documentId.localeCompare(b.documentId)).map(sourceSelector), requestKey: key };
      }
      const body = retry, op = begin("submit");
      try {
        const value = validatePlanDetail(await options.api!.submit(s.recordId, body, op.signal), s);
        if (!op.active()) return;
        if (value.plan.sourceRevision !== body.expectedSourceRevision || !value.plan.requestedByCurrentMember
          || JSON.stringify(value.plan.sources.map(sourceSelector).sort((a, b) => a.documentId.localeCompare(b.documentId))) !== JSON.stringify(body.sources)) throw new Error("Invalid submitted plan binding");
        retry = null; accept(value); set({ uncertainRequest: false, notice: value.plan.runId ? "方案请求已保存。等待执行或生成中的请求会核对本次结果；也可点击“查看本次生成结果”。"
          : "方案请求已保存，尚未确认开始生成。请点击“恢复此方案请求”继续；恢复可能开始生成并产生费用。" });
      } catch (e) {
        if (op.active()) {
          const status = statusOf(e);
          if ([400, 401, 403, 404, 409].includes(Number(status))) retry = null;
          set({ uncertainRequest: !!retry }); fail(e);
        }
      } finally { if (op.active()) set({ pending: null }); }
    },
    async choose(id: string) {
      if (!available() || state.pending || !planId(id) || !state.history.items.some(p => p.planId === id) && id !== state.detail?.plan.planId) return;
      if (state.dirty) { set({ pendingSelection: id }); return; }
      await load(id);
    },
    cancelSelection() { set({ pendingSelection: null }); },
    async confirmSelection() {
      const id = state.pendingSelection;
      if (!id || state.pending) return;
      set({ pendingSelection: null }); await load(id); // Failed/cancelled load keeps the current editor.
    },
    async reload() {
      const id = state.detail?.plan.planId;
      if (!id || state.pending || !available()) return;
      if (state.dirty) { set({ pendingSelection: id }); return; }
      await load(id);
    },
    selectRevision(revision: number) {
      if (!available() || state.pending || state.dirty) return;
      const version = state.detail?.versions.find(v => v.revision === revision);
      if (version) set({ selectedRevision: revision, editor: structuredClone(version.content), dirty: false, notice: "已载入已保存版本；载入不会创建新版本。" });
    },
    editObservation(index: number, text: string) {
      if (!state.editor || typeof text !== "string" || text.length > 300 || !state.editor.observations[index]) return;
      edit({ ...state.editor, observations: state.editor.observations.map((v, i) => i === index ? { ...v, text } : v) });
    },
    editItem(field: PlanListField, index: number, text: string) {
      if (!state.editor || typeof text !== "string" || text.length > 300 || state.editor[field][index] === undefined) return;
      edit({ ...state.editor, [field]: state.editor[field].map((v, i) => i === index ? text : v) });
    },
    addItem(field: PlanListField) { if (state.editor && state.editor[field].length < 3) edit({ ...state.editor, [field]: [...state.editor[field], ""] }); },
    removeItem(field: PlanListField, index: number) { if (state.editor) edit({ ...state.editor, [field]: state.editor[field].filter((_, i) => i !== index) }); },
    async refresh() {
      const row = state.detail?.plan;
      if (!operate() || state.pending || options.sourceDirty || options.sourceBusy || state.dirty || state.conflict || !row?.capabilities.canRefresh
        || !row.requestedByCurrentMember || !planMatchesSavedTask(row, options.task) || !options.rights.canReadRun || !options.rights.canExecute) return;
      const op = begin("refresh"), s = scope();
      try {
        const value = validatePlanDetail(await options.api!.refresh(s.enterpriseId, s.recordId, row.planId, op.signal), s, row.planId);
        if (op.active()) { if (!samePlanBinding(value.plan, row)) throw new Error("Invalid refreshed plan binding"); accept(value); }
      }
      catch (e) { if (op.active()) fail(e); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async save() {
      if (!canEdit() || state.pending || !state.dirty || !state.editor) return;
      const row = state.detail!.plan, editor = structuredClone(state.editor), s = scope();
      try { validatePlanContent(editor, row.sources); } catch { set({ error: "请填写非空内容，每类最多 3 项，每项最多 300 个 UTF-16 单元。引用证据保持原保存版本。" }); return; }
      const op = begin("save");
      try {
        const value = validatePlanDetail(await options.api!.save(s.recordId, row.planId, { enterpriseId: s.enterpriseId, expectedRevision: row.resultRevision, content: editor }, op.signal), s, row.planId);
        if (op.active()) {
          if (!samePlanBinding(value.plan, row) || value.plan.resultRevision !== row.resultRevision + 1 || !sameContent(value.versions[0].content, editor)
            || state.detail!.versions.some(old => !value.versions.some(v => samePlanVersion(v, old)))) throw new Error("Invalid saved plan version");
          accept(value); set({ notice: `已保存新方案版本 ${value.plan.resultRevision}。人工审阅不代表发布批准。` });
        }
      } catch (e) { if (op.active()) fail(e); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async exportSelected() {
      const row = state.detail?.plan, revision = state.selectedRevision;
      const selected = state.detail?.versions.find(v => v.revision === revision);
      if (!available() || state.pending || !options.rights.canExport || !options.enterprise?.canExport || !row?.capabilities.canExport || !revision || !selected || !options.api?.deliverExport) return;
      const op = begin("export"), s = scope(), api = options.api;
      try {
        const value = validatePlanExport(await api.exportVersion(s.enterpriseId, s.recordId, row.planId, revision, op.signal), s, row.planId, revision);
        if (!op.active() || state.detail?.plan.planId !== row.planId || state.selectedRevision !== revision) return;
        if (!samePlanBinding(value.plan, row) || !samePlanVersion(value.version, selected)) throw new Error("Invalid exported plan binding");
        api.deliverExport!(value); // Synchronous original fence check immediately before the original host Blob sink.
        if (op.active()) set({ notice: `已导出已保存方案版本 ${revision}，不包含未保存输入。` });
      } catch (e) { if (op.active()) fail(e); }
      finally { if (op.active()) set({ pending: null }); }
    },
    validEditor() { try { return !!state.editor && !!state.detail && !!validatePlanContent(state.editor, state.detail.plan.sources); } catch { return false; } },
    canEdit,
  };
  return controller;
}
export type MarketingPlanController = ReturnType<typeof createMarketingPlanController>;
export const planItemValid = (text: string) => boundedPlanText(text);
