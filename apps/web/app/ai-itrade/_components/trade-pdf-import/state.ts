import { isTradePdfAbort, tradePdfFailure, validateTradePdfCreated, validateTradePdfPage, validateTradePdfPreview, validateTradePdfSource, validateTradePdfSummary, validateTradePdfUpload } from "./model";
import type { TradeFileDescriptor, TradeUploadProgress } from "../trade-workbench/documents-types";
import type { TradePdfCreateInput, TradePdfDetail, TradePdfDocumentType, TradePdfImportApi, TradePdfImportProps, TradePdfPage, TradePdfPreview, TradePdfSummary } from "./types";

export type TradePdfState = Readonly<{
  file: TradeFileDescriptor | null; documentType: TradePdfDocumentType; preview: TradePdfPreview | null; previewPage: number;
  binding: TradePdfCreateInput | null; imported: TradePdfSummary | null; source: TradePdfDetail | null; sourcePage: number;
  list: TradePdfPage | null; page: number; pending: string | null; error: string; notice: string;
  denied: boolean; suspended: boolean; conflict: boolean;
  uploadProgress: TradeUploadProgress | null;
}>;
const initial = (): TradePdfState => ({ file: null, documentType: "contract", preview: null, previewPage: 1, binding: null, imported: null,
  source: null, sourcePage: 1, list: null, page: 1, pending: null, error: "", notice: "", denied: false, suspended: false, conflict: false, uploadProgress: null });
export function createTradePdfController(options: {
  api: TradePdfImportApi; enterpriseId: string; permissions: TradePdfImportProps["permissions"];
  upload?: TradePdfImportProps["upload"]; onOpenRecord?: TradePdfImportProps["onOpenRecord"]; requestKey?: () => string;
}) {
  let api = options.api, state = initial(), epoch = 0, disposed = false, abort: AbortController | null = null;
  let openRecord = options.onOpenRecord;
  const listeners = new Set<VoidFunction>();
  const set = (patch: Partial<TradePdfState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const permitted = () => !disposed && !state.denied && !state.suspended && options.permissions.view;
  const write = () => permitted() && options.permissions.operate;
  async function run(pending: string, action: (signal: AbortSignal, active: () => boolean) => Promise<void>, importConflict = false) {
    if (!permitted() || state.pending) return;
    const ticket = ++epoch, request = new AbortController(); abort = request;
    const active = () => !disposed && ticket === epoch;
    set({ pending, error: "", notice: "" });
    try { await action(request.signal, active); }
    catch (error) {
      if (!active()) return;
      if (isTradePdfAbort(error)) { set({ notice: "请求已取消；导入结果需用原请求明确重试确认。" }); return; }
      const failure = tradePdfFailure(error);
      if (failure.denied) { cancel(); set({ ...initial(), denied: true, error: failure.message }); }
      else set({ error: failure.message, source: null, list: null, conflict: (importConflict && failure.conflict) || state.conflict });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: VoidFunction) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    updatePorts(next: TradePdfImportApi, callback: TradePdfImportProps["onOpenRecord"]) { api = next; openRecord = callback; },
    start() { disposed = false; return controller.load(1); },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() { const denied = state.denied; cancel(); set({ ...initial(), denied, suspended: true, notice: "页面资料已收起，请重新加载当前企业。" }); },
    resume() { if (disposed || state.denied) return Promise.resolve(); set({ suspended: false }); return controller.load(1); },
    cancelRequest() {
      if (!state.pending) return;
      cancel(); set({ pending: null, notice: "已取消本页等待；系统可能已完成导入，请用同一请求重试确认。" });
    },
    selectFile(value: TradeFileDescriptor | null) {
      if (!write() || state.pending) return;
      try { set({ file: value ? validateTradePdfUpload(value) : null, preview: null, binding: null, imported: null, conflict: false, error: "",
        notice: value ? "" : "已移除本次文件选择，可重新选择或上传。已上传文件和已保存记录仍保留。" }); }
      catch (error) { set({ error: tradePdfFailure(error).message }); }
    },
    setType(documentType: TradePdfDocumentType) {
      if (write() && !state.pending) set({ documentType, preview: null, binding: null, imported: null, conflict: false, error: "", notice: "" });
    },
    upload(file: File) {
      if (!write() || state.pending || !options.upload) return Promise.resolve();
      if (!file.size || file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name)) {
        set({ error: "请选择不超过 5MB 的文字 PDF。" }); return Promise.resolve();
      }
      set({ uploadProgress: null });
      return run("上传原文件", async (signal, active) => {
        const result = await options.upload!(file, progress => { if (active()) set({ uploadProgress: progress }); }, signal);
        if (active()) set({ file: validateTradePdfUpload(result), preview: null, binding: null, imported: null, conflict: false,
          notice: "原文件已上传，尚未提取或导入贸易文档。" });
      });
    },
    extract() {
      if (!write() || state.pending || !state.file) return Promise.resolve();
      const input = { enterpriseId: options.enterpriseId, fileAssetId: state.file.id, documentType: state.documentType };
      set({ preview: null, previewPage: 1 });
      return run("提取原 PDF 文字与页码", async (signal, active) => {
        const raw = await api.preview(input, signal);
        if (!active()) return;
        const preview = validateTradePdfPreview(raw, input), binding = state.binding;
        set({ preview, conflict: false, binding: binding && binding.fileAssetId === input.fileAssetId && binding.documentType === input.documentType && binding.expectedChecksum === preview.file.checksum ? binding : null,
          notice: state.imported ? "文字已重新提取；已导入记录保持原源版本，可核验来源或继续原流程。" : "文字已提取，尚未导入。请按原页码核对，再明确确认导入。" });
      });
    },
    confirm() {
      if (!write() || state.pending || state.conflict || !state.preview || !state.file || state.imported) return Promise.resolve();
      const input = state.binding ?? { enterpriseId: options.enterpriseId, fileAssetId: state.file.id, documentType: state.documentType,
        expectedChecksum: state.preview.file.checksum, idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() };
      set({ binding: input });
      return run("确认导入原贸易文档", async (signal, active) => {
        const raw = await api.create(input, signal);
        if (active()) set({ imported: validateTradePdfCreated(raw, input), source: null, list: null,
          notice: "已取得原贸易文档记录。识别、人工复核和报告尚需进入原记录流程确认。" });
      }, true);
    },
    load(page = state.page) {
      if (!permitted() || state.pending || !Number.isSafeInteger(page) || page < 1 || page > 100000) return Promise.resolve();
      set({ list: null, page });
      return run("读取贸易 PDF 导入记录", async (signal, active) => {
        const result = await api.list(options.enterpriseId, page, 20, signal);
        if (active()) set({ list: validateTradePdfPage(result, options.enterpriseId, page, 20) });
      });
    },
    open(id: string) {
      if (!permitted() || state.pending) return Promise.resolve();
      set({ source: null, sourcePage: 1 });
      return run("重新核验原贸易版本与文件资格", async (signal, active) => {
        const raw = await api.read(options.enterpriseId, id, signal);
        if (!active()) return;
        const selected = validateTradePdfSummary(raw, options.enterpriseId, id);
        const source = await api.source(options.enterpriseId, id, signal);
        if (active()) set({ source: validateTradePdfSource(source, options.enterpriseId, id, selected) });
      });
    },
    previewPage(page: number) { if (permitted() && !state.pending && state.preview && Number.isSafeInteger(page) && page >= 1 && page <= state.preview.pageCount) set({ previewPage: page }); },
    sourcePage(page: number) { if (permitted() && !state.pending && state.source && Number.isSafeInteger(page) && page >= 1 && page <= state.source.pageCount) set({ sourcePage: page }); },
    closeSource() { set({ source: null }); },
    openOriginal() {
      const record = state.source ?? state.imported;
      if (permitted() && !state.pending && (state.source || !state.conflict) && record && openRecord) openRecord(record.recordId);
    },
  };
  return controller;
}
export type TradePdfController = ReturnType<typeof createTradePdfController>;
