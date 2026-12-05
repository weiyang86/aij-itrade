import type { TradeReport } from "../reports-types";
import { validateAnalysisReport } from "../reports-source";
import { needsSameRequestRead, SAME_REQUEST_READ_LIMIT, waitForSameRequest } from "../same-request";
import { sameTradeDraft } from "../model";
import { findSavedAnalysis, savedAnalysisMessage } from "./saved-result";
import { analysisInputIssue, cloneReview, validRevision, validateAnalysisDetail, validateAnalysisReview, validateAnalysisReviewVersion, validateAnalysisSummary } from "./source";
import type { AnalysisDetail, AnalysisDocument, AnalysisPage, AnalysisReview, AnalysisReviewsPage, AnalysisReviewVersion, AnalysisSummary, TradeAnalysisApi } from "./types";

export type AnalysisAccess = { view: boolean; operate: boolean; execute: boolean; readRun: boolean };
export type AnalysisState = { page: AnalysisPage; detail: AnalysisDetail | null; editor: AnalysisReview | null; dirty: boolean;
  reviewPage: AnalysisReviewsPage; selectedReview: AnalysisReviewVersion | null; report: TradeReport | null;
  pending: "list" | "detail" | "submit" | "refresh" | "review" | "reviews" | "reviewVersion" | "report" | null;
  error: string; notice: string; conflict: boolean; uncertain: boolean };
type Options = { api: TradeAnalysisApi; enterpriseId: string; document: AnalysisDocument; access: AnalysisAccess;
  requestKey?: () => string; onReportCreated?: (report: TradeReport) => void; wait?: (signal: AbortSignal) => Promise<void> };
const page = <T>(): { items: T[]; total: number; page: number; pageSize: number } => ({ items: [], total: 0, page: 1, pageSize: 20 });
const empty = (): AnalysisState => ({ page: page(), detail: null, editor: null, dirty: false, reviewPage: page(), selectedReview: null,
  report: null, pending: null, error: "", notice: "", conflict: false, uncertain: false });
const invalid = () => new Error("Unexpected trade analysis response");
function status(error: unknown) { return error && typeof error === "object" && "status" in error ? Number(error.status) : 0; }
export function analysisFailure(error: unknown) {
  if (error instanceof Error && error.message === "ANALYSIS_SOURCE") return savedAnalysisMessage.source;
  if (error && typeof error === "object" && (("code" in error && error.code === "UI_RESPONSE_STALE") || ("name" in error && error.name === "AbortError"))) return "会话正在重新核验，本次操作已取消；未保存人工输入仍保留。";
  if (status(error) === 401) return "登录已失效，请重新登录后读取系统历史。";
  if (status(error) === 403) return "当前操作权限已失效，请重新核验授权；本账号未保存人工输入仍保留。";
  if (status(error) === 404) return "此文档、分析或人工版本当前不可访问，请刷新系统历史。";
  if (status(error) === 409) return "保存版本发生冲突；未保存输入仍保留，请读取最新分析后比较并再次确认。";
  if (status(error) === 400) return "输入未通过校验，请检查已保存源版本、长度与人工内容。原文不会被截断。";
  if (status(error) === 410) return "原模型内容已过期；不能恢复为分析成功，请核查原运行。";
  return "本次操作尚未确认。请读取历史或使用原请求重试；未保存输入仍保留。";
}
function validatePage<T>(value: { items: T[]; total: number; page: number; pageSize: number }, requestedPage: number, check: (item: T) => void) {
  if (!value || value.page !== requestedPage || value.pageSize !== 20 || !Number.isSafeInteger(value.total) || value.total < 0
    || !Array.isArray(value.items) || value.items.length > 20 || value.items.length > value.total) throw invalid();
  value.items.forEach(check); return value;
}

/** Server-only saved truth, memory-only edits, identity fences and explicit CAS confirmation. */
export function createAnalysisController(options: Options) {
  let api = options.api, document = options.document, access = options.access, disposed = false, generation = 0;
  let abort: AbortController | null = null, retryKey: string | null = null;
  let state = empty();
  const listeners = new Set<() => void>();
  const set = (patch: Partial<AnalysisState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const allowed = () => !disposed && access.view && !state.pending;
  const check = (value: AnalysisDetail, expectedId?: string) => validateAnalysisDetail(value, options.enterpriseId, document.id, expectedId);
  function cancel() { generation++; abort?.abort(); abort = null; }
  function accept(value: AnalysisDetail, saved = false) {
    const previous = state.detail;
    if (previous?.analysis.id === value.analysis.id) {
      if (previous.source.revision !== value.source.revision || !sameTradeDraft(previous.source.draft, value.source.draft)
        || (previous.analysis.runId && previous.analysis.runId !== value.analysis.runId)
        || (previous.suggestion && JSON.stringify(previous.suggestion) !== JSON.stringify(value.suggestion))
        || previous.analysis.reviewRevision > value.analysis.reviewRevision) throw invalid();
    }
    const keep = !saved && state.dirty && previous?.analysis.id === value.analysis.id;
    const content = value.review ?? value.suggestion;
    set({ detail: value, conflict: false, ...(keep ? {} : { editor: content ? cloneReview(content) : null, dirty: false }),
      ...(previous?.analysis.id === value.analysis.id ? {} : { selectedReview: null, reviewPage: page(), report: null }) });
  }
  function failure(error: unknown) {
    if (status(error) === 401) { retryKey = null; set(empty()); }
    set({ error: analysisFailure(error), ...(status(error) === 409 ? { conflict: true } : {}) });
  }
  async function reconcile(value: AnalysisDetail, signal: AbortSignal): Promise<AnalysisDetail> {
    let current = value;
    for (let attempt = 0; attempt < SAME_REQUEST_READ_LIMIT && needsSameRequestRead(current.analysis.status, !!current.suggestion, current.analysis.parseErrorCode); attempt++) {
      if (!current.analysis.requestedByCurrentMember || !access.operate || !access.execute || !access.readRun || disposed || signal.aborted) break;
      accept(current);
      await (options.wait ?? waitForSameRequest)(signal);
      if (disposed || signal.aborted) break;
      const next = check(await api.refresh(options.enterpriseId, document.id, current.analysis.id, signal), current.analysis.id);
      if (current.analysis.runId && next.analysis.runId !== current.analysis.runId || next.analysis.promptVersion !== current.analysis.promptVersion) throw invalid();
      current = next;
    }
    if (!disposed && !signal.aborted && needsSameRequestRead(current.analysis.status, !!current.suggestion, current.analysis.parseErrorCode)) {
      set({ notice: "本页自动等待已结束，请点击继续读取当前请求。系统未另建分析；请勿重复生成。" });
    }
    return current;
  }
  async function run<T>(pending: NonNullable<AnalysisState["pending"]>, call: (signal: AbortSignal) => Promise<T>, success: (value: T) => void) {
    if (!allowed()) return false;
    const token = ++generation; abort = new AbortController();
    set({ pending, error: "", notice: "" });
    try {
      const value = await call(abort.signal);
      if (disposed || token !== generation) return false;
      success(value); return true;
    } catch (error) {
      if (disposed || token !== generation) return false;
      if (pending === "submit") set({ uncertain: true });
      failure(error); return false;
    } finally { if (!disposed && token === generation) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    update(nextDocument: AnalysisDocument, nextAccess: AnalysisAccess, nextApi = api) {
      if (document.id !== nextDocument.id) { cancel(); retryKey = null; set(empty()); }
      else if (document.revision !== nextDocument.revision || api !== nextApi || Object.keys(access).some(key => access[key as keyof AnalysisAccess] !== nextAccess[key as keyof AnalysisAccess])) {
        cancel(); set({ pending: null });
        // An uncertain request key belongs to exactly one saved source revision.
        if (document.revision !== nextDocument.revision) { retryKey = null; set({ uncertain: false }); }
      }
      document = nextDocument; access = nextAccess; api = nextApi;
      if (!access.view) { retryKey = null; set(empty()); }
    },
    dispose() { disposed = true; cancel(); retryKey = null; set(empty()); },
    async start() {
      disposed = false;
      const token = generation + 1;
      await controller.list(1);
      if (disposed || token !== generation || state.dirty || state.error) return;
      let fallback: AnalysisSummary | null = null;
      await run("detail", signal => findSavedAnalysis(api, options.enterpriseId, document.id, document,
        () => !disposed && !signal.aborted), result => {
        if (result.detail) accept(result.detail);
        else { fallback = result.latest; if (result.issue && result.issue !== "missing") set({ notice: savedAnalysisMessage[result.issue] }); }
      });
      if (fallback && !disposed && !state.error && !state.dirty) await controller.open((fallback as AnalysisSummary).id);
    },
    async list(requestedPage = state.page.page) {
      if (!validRevision(requestedPage)) return;
      await run("list", async signal => {
        const value = validatePage(await api.list(options.enterpriseId, document.id, requestedPage, 20, signal), requestedPage,
          item => validateAnalysisSummary(item, options.enterpriseId, document.id));
        if (new Set(value.items.map(item => item.id)).size !== value.items.length) throw invalid();
        return value;
      }, value => set({ page: value }));
    },
    async open(id: string) {
      if (state.dirty && state.detail?.analysis.id !== id) return;
      await run("detail", async signal => reconcile(check(await api.detail(options.enterpriseId, document.id, id, signal), id), signal), value => {
        const keep = state.dirty; accept(value);
        if (keep) set({ notice: "最新人工版本已读取；本页输入仍保留，请比较后再次确认。" });
      });
    },
    edit(value: AnalysisReview) {
      if (!allowed() || !access.operate || !state.detail?.suggestion || !state.editor) return;
      // Blank intermediate text is a valid editing state; strict content validation happens on confirmation.
      if (value.items.length !== state.detail.suggestion.items.length || new Set(value.items.map(item => item.id)).size !== value.items.length
        || value.items.some(item => !state.detail!.suggestion!.items.some(original => original.id === item.id && original.kind === item.kind))) return;
      set({ editor: cloneReview(value), dirty: true, notice: "" });
    },
    discard() {
      if (!allowed()) return;
      const content = state.detail?.review ?? state.detail?.suggestion;
      set({ editor: content ? cloneReview(content) : null, dirty: false, notice: "已放弃本页未保存人工输入。" });
    },
    async submit() {
      if (!allowed() || !access.operate || !access.execute || !access.readRun || state.dirty || state.conflict || analysisInputIssue(document.draft)) return;
      if (state.detail?.analysis.parseErrorCode) { set({ notice: "原分析结果未通过引用校验。请明确点击重新分析此文档；不会自动创建新的付费分析。" }); return; }
      if (state.detail) {
        if (!state.detail.suggestion) await controller.refresh();
        else set({ notice: "已有可用分析。可继续查看风险识别并保存报告；重新分析需使用单独的重新分析入口。" });
        return;
      }
      retryKey ??= (options.requestKey ?? (() => crypto.randomUUID()))();
      const sourceRevision = document.revision;
      await run("submit", async signal => {
        const value = check(await api.submit(document.id, { enterpriseId: options.enterpriseId, expectedRevision: sourceRevision, idempotencyKey: retryKey! }, signal));
        if (value.analysis.sourceRevision !== sourceRevision || !value.analysis.requestedByCurrentMember) throw invalid();
        return reconcile(value, signal);
      }, value => { accept(value); retryKey = null; set({ uncertain: false }); });
    },
    async newRequest() {
      if (!allowed() || !access.operate || !access.execute || !access.readRun || state.dirty || analysisInputIssue(document.draft)) return;
      retryKey = null; set({ uncertain: false, conflict: false, detail: null, editor: null }); await controller.submit();
    },
    async refresh() {
      const row = state.detail?.analysis;
      if (!row?.requestedByCurrentMember || !access.operate || !access.execute || !access.readRun) return;
      await run("refresh", async signal => reconcile(check(await api.refresh(options.enterpriseId, document.id, row.id, signal), row.id), signal), value => {
        accept(value);
      });
    },
    async save() {
      const row = state.detail?.analysis, editor = state.editor, suggestion = state.detail?.suggestion;
      if (!row || !editor || !suggestion || !access.operate || state.conflict || row.status !== "succeeded" || row.parseErrorCode) return;
      try { validateAnalysisReview(editor, suggestion); } catch { set({ error: "请检查人工摘要与条目，条目 ID、分类和原文引用不可更改。" }); return; }
      await run("review", async signal => {
        const value = check(await api.review(document.id, row.id, { enterpriseId: options.enterpriseId, expectedReviewRevision: row.reviewRevision, review: cloneReview(editor) }, signal), row.id);
        if (value.review?.revision !== row.reviewRevision + 1) throw invalid();
        return value;
      }, value => { accept(value, true); set({ selectedReview: value.review, report: null,
        notice: `人工确认已由系统追加为版本 ${value.review!.revision}，原模型建议与源文档保持留存。` }); });
    },
    async reviews(requestedPage = 1) {
      const row = state.detail?.analysis, suggestion = state.detail?.suggestion;
      if (!row || !suggestion || !validRevision(requestedPage)) return;
      await run("reviews", async signal => {
        const value = validatePage(await api.reviews(options.enterpriseId, document.id, row.id, requestedPage, 20, signal), requestedPage,
          item => validateAnalysisReviewVersion(item, suggestion));
        if (new Set(value.items.map(item => item.revision)).size !== value.items.length || value.items.some(item => item.revision > row.reviewRevision)) throw invalid();
        return value;
      }, value => set({ reviewPage: value }));
    },
    async reviewVersion(revision: number) {
      const row = state.detail?.analysis, suggestion = state.detail?.suggestion;
      if (!row || !suggestion || !validRevision(revision) || revision > row.reviewRevision) return;
      await run("reviewVersion", async signal => {
        const value = validateAnalysisReviewVersion(await api.reviewVersion(options.enterpriseId, document.id, row.id, revision, signal), suggestion);
        if (value.revision !== revision) throw invalid();
        return value;
      }, value => set({ selectedReview: value, report: null }));
    },
    async report() {
      const detail = state.detail, review = state.selectedReview ?? detail?.review;
      if (!detail || !review || !api.createReport || !access.operate || state.dirty) return;
      await run("report", async () => {
        const value = await api.createReport!(document.id, { enterpriseId: options.enterpriseId, sourceRevision: detail.analysis.sourceRevision,
          analysisId: detail.analysis.id, analysisRevision: review.revision });
        validateAnalysisReport(value, options.enterpriseId, document.id, detail.analysis.id, review.revision);
        if (value.sourceRevision !== detail.analysis.sourceRevision) throw invalid();
        return value;
      }, value => { set({ report: value, notice: "贸易分析建议报告已由原报告服务保存，可在报告历史中读取与授权导出。" }); options.onReportCreated?.(value); });
    },
    async saveReport() {
      if (state.detail?.review && !state.dirty) { await controller.report(); return; }
      await controller.save();
      if (!state.error && state.detail?.review && !state.dirty) await controller.report();
    },
  };
  return controller;
}
export type AnalysisController = ReturnType<typeof createAnalysisController>;
