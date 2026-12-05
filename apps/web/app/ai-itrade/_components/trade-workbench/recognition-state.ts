import type { SavedTradeDocument } from "./documents-types";
import type { RecognitionDetail, RecognitionPage, RecognitionReview, RecognitionSummary, TradeRecognitionApi } from "./recognition-types";
import { needsAcceptedRunRead, SAME_REQUEST_READ_LIMIT, waitForSameRequest } from "./same-request";

export type RecognitionState = {
  page: RecognitionPage; detail: RecognitionDetail | null; editor: RecognitionReview | null; dirty: boolean;
  pending: "list" | "detail" | "submit" | "refresh" | "review" | null;
  error: string; notice: string; conflict: boolean; uncertain: boolean;
};
type Access = { operate: boolean; execute: boolean; readRun: boolean; sourceDirty: boolean; documentBusy: boolean };
type Options = { api: TradeRecognitionApi; document: SavedTradeDocument; access: Access;
  onReviewed?: (document: SavedTradeDocument) => void; requestKey?: () => string; wait?: (signal: AbortSignal) => Promise<void> };
const invalid = () => new Error("Invalid recognition response");
const id = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const revision = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2147483646;
const clone = (value: RecognitionReview): RecognitionReview => ({ ...value, fields: value.fields.map(({ id, label, value }) => ({ id, label, value })) });
const emptyPage = (): RecognitionPage => ({ items: [], total: 0, page: 1, pageSize: 20 });
function summary(value: RecognitionSummary, document: SavedTradeDocument) {
  if (!value || !id(value.id) || value.recordId !== document.id || value.enterpriseId !== document.enterpriseId || !revision(value.sourceRevision)
    || typeof value.sourceIsCurrent !== "boolean" || typeof value.requestedByCurrentMember !== "boolean"
    || ![null, "queued", "running", "succeeded", "failed", "unknown"].includes(value.status)
    || !(value.runId === null || id(value.runId)) || (value.runId === null) !== (value.status === null)
    || !["itrade-trade-recognition/v1", "itrade-trade-recognition/v2"].includes(value.promptVersion) || ![null, "RECOGNITION_OUTPUT_INVALID"].includes(value.parseErrorCode)
    || !(value.reviewedRevision === null || revision(value.reviewedRevision))
    || !Number.isFinite(Date.parse(value.createdAt)) || !Number.isFinite(Date.parse(value.updatedAt))) throw invalid();
  return value;
}
function review(value: RecognitionReview) {
  if (!value || !["contract", "invoice", "packing-list", "customs", "other"].includes(value.documentType) || typeof value.summary !== "string" || value.summary.length > 2000
    || !Array.isArray(value.fields) || value.fields.length > 16 || new Set(value.fields.map(field => field.id)).size !== value.fields.length
    || value.fields.some(field => !id(field.id) || typeof field.label !== "string" || !field.label.trim() || field.label.length > 80
      || typeof field.value !== "string" || !field.value.trim() || field.value.length > 4000)) throw invalid();
  return value;
}
function detail(value: RecognitionDetail, document: SavedTradeDocument, expectedId?: string) {
  const row = summary(value?.recognition, document);
  if (expectedId && row.id !== expectedId) throw invalid();
  if (value.suggestion) {
    review(value.suggestion);
    if (row.promptVersion === "itrade-trade-recognition/v1" && !["contract", "invoice", "packing-list"].includes(value.suggestion.documentType)
      || row.sourceRevision === document.revision && value.suggestion.documentType !== document.draft.documentType) throw invalid();
    if (!value.suggestion.fields.length || value.suggestion.fields.some(field => typeof field.quote !== "string" || !field.quote.trim() || field.quote.length > 4000
      || !Number.isInteger(field.start) || field.start < 0 || field.end !== field.start + field.quote.length
      || !Number.isInteger(field.occurrence) || field.occurrence < 1
      || (row.sourceRevision === document.revision && document.draft.text.slice(field.start, field.end) !== field.quote))) throw invalid();
  }
  if (value.review) { review(value.review);
    if (row.promptVersion === "itrade-trade-recognition/v1" && !["contract", "invoice", "packing-list"].includes(value.review.documentType)) throw invalid();
  }
  if (!!value.review !== (row.reviewedRevision !== null)) throw invalid();
  return value;
}
function sameRequest(previous: RecognitionSummary, next: RecognitionSummary) {
  if (previous.id !== next.id || previous.sourceRevision !== next.sourceRevision || previous.promptVersion !== next.promptVersion
    || previous.requestedByCurrentMember !== next.requestedByCurrentMember || previous.runId && next.runId !== previous.runId) throw invalid();
}
export function recognitionFailure(error: unknown): string {
  const info = error && typeof error === "object" ? error as { status?: number; code?: string } : {};
  if (info.code === "UI_RESPONSE_STALE" || (error instanceof Error && error.name === "AbortError")) return "会话正在重新核验，本次操作已取消；未保存更正仍保留。";
  if (info.status === 401) return "登录已失效，请重新登录。";
  if (info.status === 403) return "当前操作权限已失效，请重新核验授权；本账号未保存更正仍保留。";
  if (info.code === "TRADE_RECOGNITION_CONTEXT_LIMIT") return "当前模型可处理的原文容量不足，识别尚未完成。请联系管理员调整识别模型配置后重试原请求；原文未截断。";
  if (info.code === "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED") return "累计 AI 调用次数已用完。管理员请到“AI 设置与预算”查看已用次数和实际生效上限；仅调整金额不会增加次数。提高次数后点击“继续原识别请求”即可。";
  if (info.code === "TRADE_RECOGNITION_LIMIT_REACHED") return "本周期模型金额预算不足，已有任务的预留也计入用量。管理员请到“AI 设置与预算”核查实际生效的项目及 Workspace 上限；保存生效后继续原识别请求，不会自动另建识别。";
  if (info.status === 404) return "此文档或识别记录不可访问，请刷新已保存文档。";
  if (info.status === 409) return "源版本或识别关联已变化。未保存输入仍保留，请读取最新版本后复核。";
  if (info.status === 400) return "请先保存支持类型的原文，再检查人工更正内容。文件关联不会自动执行 OCR。";
  if (info.status === 410) return "原模型内容已过期，不能恢复为识别成功；请核查原运行。";
  return "本次操作尚未确认，请读取历史或使用原请求重试；未保存更正仍保留。";
}

/** Memory only; every async response is fenced by identity lifecycle, and never replaces dirty review input. */
export function createRecognitionController(options: Options) {
  let api = options.api;
  let document = options.document, access = options.access, disposed = false, generation = 0;
  let abort: AbortController | null = null, retryKey: string | null = null;
  let state: RecognitionState = { page: emptyPage(), detail: null, editor: null, dirty: false, pending: null, error: "", notice: "", conflict: false, uncertain: false };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<RecognitionState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const current = () => state.detail?.recognition.sourceRevision === document.revision && state.detail.recognition.sourceIsCurrent && !state.conflict;
  function begin(pending: RecognitionState["pending"]) {
    const token = ++generation; abort?.abort(); abort = new AbortController(); set({ pending, error: "", notice: "" });
    return { signal: abort.signal, active: () => !disposed && token === generation };
  }
  function accept(value: RecognitionDetail) {
    const keep = state.dirty && state.detail?.recognition.id === value.recognition.id;
    const content = value.review ?? value.suggestion;
    set({ detail: value, ...(keep ? {} : { editor: content ? clone(content) : null, dirty: false }), conflict: false });
  }
  function failure(error: unknown) {
    const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
    if (status === 401) { retryKey = null; set({ page: emptyPage(), detail: null, editor: null, dirty: false, uncertain: false }); }
    set({ error: recognitionFailure(error), ...(status === 409 ? { conflict: true } : {}) });
  }
  async function reconcile(value: RecognitionDetail, operation: { signal: AbortSignal; active: () => boolean }) {
    let current = value;
    const needsRead = (value: RecognitionDetail) => needsAcceptedRunRead(value.recognition.runId, value.recognition.status, !!value.suggestion, value.recognition.parseErrorCode);
    for (let attempt = 0; attempt < SAME_REQUEST_READ_LIMIT && needsRead(current); attempt++) {
      if (!operation.active() || !current.recognition.requestedByCurrentMember || !access.operate || !access.execute || !access.readRun || access.documentBusy) break;
      accept(current);
      await (options.wait ?? waitForSameRequest)(operation.signal);
      if (!operation.active()) return current;
      const next = detail(await api.refresh(document.enterpriseId, document.id, current.recognition.id, operation.signal), document, current.recognition.id);
      sameRequest(current.recognition, next.recognition);
      current = next;
    }
    if (operation.active() && needsRead(current)) {
      set({ notice: "本页自动等待已结束，请继续读取当前请求；系统没有再次提交识别。" });
    }
    return current;
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    update(documentValue: SavedTradeDocument, accessValue: Access, apiValue = api) {
      const changed = document.id !== documentValue.id || document.revision !== documentValue.revision
        || Object.keys(access).some(key => access[key as keyof Access] !== accessValue[key as keyof Access]);
      document = documentValue; access = accessValue;
      if (apiValue !== api || changed) {
        generation++; abort?.abort(); api = apiValue;
        set({ pending: null, notice: "宿主连接已重新核验，未保存更正仍保留。" });
      }
    },
    dispose() { disposed = true; generation++; abort?.abort(); retryKey = null; set({ page: emptyPage(), detail: null, editor: null, dirty: false, pending: null, error: "", notice: "", conflict: false, uncertain: false }); },
    async start() { disposed = false; await controller.list();
      const selected = state.page.items.find(item => item.sourceRevision === document.revision) ?? state.page.items[0];
      if (selected && !state.dirty) await controller.open(selected.id);
    },
    async list(page = state.page.page) {
      if (disposed || state.pending) return;
      const op = begin("list");
      try {
        const value = await api.list(document.enterpriseId, document.id, page, op.signal);
        if (!value || value.page !== page || value.pageSize !== 20 || !Number.isInteger(value.total) || value.total < 0 || !Array.isArray(value.items)
          || value.items.length > 20 || value.items.length > value.total || new Set(value.items.map(item => item.id)).size !== value.items.length) throw invalid();
        value.items.forEach(item => summary(item, document));
        if (op.active()) set({ page: value });
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async open(recognitionId: string) {
      if (disposed || state.pending || state.dirty) return;
      const op = begin("detail");
      // History is strictly read-only: refresh may submit an unbound request.
      try { const value = detail(await api.detail(document.enterpriseId, document.id, recognitionId, op.signal), document, recognitionId); if (op.active()) accept(value); }
      catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    edit(value: RecognitionReview) {
      if (disposed || state.pending || !access.operate || !current() || state.detail?.recognition.reviewedRevision || !state.editor) return;
      set({ editor: clone(value), dirty: true, notice: "" });
    },
    discard() { if (!state.pending && state.detail) { const content = state.detail.review ?? state.detail.suggestion; set({ editor: content ? clone(content) : null, dirty: false }); } },
    async submit() {
      if (disposed || state.pending || !access.operate || !access.execute || access.sourceDirty || access.documentBusy || state.dirty || state.conflict
        || !document.draft.text.trim() || !["contract", "invoice", "packing-list", "customs", "other"].includes(document.draft.documentType)) return;
      // A selected request (including success, failure or missing binding) always
      // keeps its server key/Run. Only newRequest explicitly authorizes a new one.
      if (state.detail) { await controller.refresh(); return; }
      retryKey ??= (options.requestKey ?? (() => crypto.randomUUID()))();
      const op = begin("submit");
      try {
        const value = detail(await api.submit(document.id, { enterpriseId: document.enterpriseId, expectedRevision: document.revision, idempotencyKey: retryKey }, op.signal), document);
        if (value.recognition.sourceRevision !== document.revision || !value.recognition.requestedByCurrentMember) throw invalid();
        if (op.active()) { accept(value); retryKey = null; set({ uncertain: false }); const settled = await reconcile(value, op); if (op.active()) { accept(settled);
          if (settled.suggestion) set({ notice: "识别结果已保存，AI 建议未写入文档版本。请核对摘要和关键字段。" }); } }
      } catch (error) { if (op.active()) { set({ uncertain: true }); failure(error); } }
      finally { if (op.active()) set({ pending: null }); }
    },
    async newRequest() {
      if (disposed || state.pending || !access.operate || !access.execute || access.sourceDirty || access.documentBusy || state.dirty
        || !document.draft.text.trim() || !["contract", "invoice", "packing-list", "customs", "other"].includes(document.draft.documentType)) return;
      // Only this explicit user action may abandon an uncertain key and authorize a fresh paid request.
      retryKey = null; set({ uncertain: false, conflict: false, detail: null, editor: null }); await controller.submit();
    },
    async refresh() {
      const row = state.detail?.recognition;
      if (disposed || state.pending || !row?.requestedByCurrentMember || !access.operate || !access.readRun || !access.execute || access.documentBusy) return;
      if (!row.runId && (access.sourceDirty || state.dirty || state.conflict || !current())) return;
      const op = begin("refresh");
      try {
        const value = detail(await api.refresh(document.enterpriseId, document.id, row.id, op.signal), document, row.id);
        sameRequest(row, value.recognition);
        if (op.active()) { accept(value); const settled = await reconcile(value, op); if (op.active()) accept(settled); }
      }
      catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
    async save() {
      const row = state.detail?.recognition, editor = state.editor;
      if (disposed || state.pending || !access.operate || access.sourceDirty || access.documentBusy || !row || !current() || row.reviewedRevision !== null
        || !state.detail?.suggestion || row.status !== "succeeded" || row.parseErrorCode || !editor) return;
      try { review(editor); } catch { set({ error: "请检查人工更正的分类、摘要与字段长度。" }); return; }
      const op = begin("review"), expectedRevision = document.revision;
      try {
        const value = detail(await api.review(document.id, row.id, { enterpriseId: document.enterpriseId, expectedRevision, review: clone(editor) }, op.signal), document, row.id) as RecognitionDetail & { document: SavedTradeDocument };
        if (value.recognition.reviewedRevision !== expectedRevision + 1 || value.document?.id !== document.id || value.document.enterpriseId !== document.enterpriseId || value.document.revision !== expectedRevision + 1) throw invalid();
        if (op.active()) { accept(value); set({ dirty: false, notice: `人工复核已保存为文档版本 ${value.document.revision}。AI 建议与人工值分别留存；可用原人工报告功能继续处理。` }); options.onReviewed?.(value.document); }
      } catch (error) { if (op.active()) failure(error); }
      finally { if (op.active()) set({ pending: null }); }
    },
  };
  return controller;
}
