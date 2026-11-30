import { pdfFailure, validateImport, validatePage, validateSource, validateUpload } from "./model";
import type { PdfCreateInput, PdfImport, PdfImportPage, PdfKnowledgeApi, PdfKnowledgeProps, PdfSource, PdfUpload } from "./types";

export type PdfState = Readonly<{
  list: PdfImportPage | null; selected: PdfImport | null; source: PdfSource | null; sourcePage: number;
  draft: { documentCode: string; title: string }; file: PdfUpload | null;
  binding: PdfCreateInput | null; page: number; pending: string | null; error: string; notice: string; denied: boolean; suspended: boolean;
}>;
const initial = (): PdfState => ({ list: null, selected: null, source: null, sourcePage: 1, draft: { documentCode: "", title: "" }, file: null,
  binding: null, page: 1, pending: null, error: "", notice: "", denied: false, suspended: false });
export function createPdfController(options: {
  api: PdfKnowledgeApi; enterpriseId: string; memberId: string; permissions: PdfKnowledgeProps["permissions"];
  upload?: PdfKnowledgeProps["upload"]; requestKey?: () => string;
}) {
  let api = options.api, state = initial(), epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<VoidFunction>();
  const scope = { enterpriseId: options.enterpriseId, memberId: options.memberId };
  const set = (patch: Partial<PdfState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const permitted = () => !disposed && !state.denied && !state.suspended && options.permissions.view && options.permissions.manage;
  const write = () => permitted() && options.permissions.operate;
  async function run(pending: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!permitted() || state.pending) return;
    const ticket = ++epoch; abort = new AbortController();
    const active = () => !disposed && ticket === epoch;
    set({ pending, error: "", notice: "" });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const failure = pdfFailure(error);
      if (failure.denied) { cancel(); set({ ...initial(), denied: true, error: failure.message }); }
      else set({ error: failure.message, source: null, selected: null, list: null });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(fn: VoidFunction) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setApi(next: PdfKnowledgeApi) { api = next; },
    start() { disposed = false; return controller.load(1); },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() { const denied = state.denied; cancel(); set({ ...initial(), denied, suspended: true, notice: "资料已收起，请重新加载当前企业。" }); },
    resume() { if (disposed || state.denied) return Promise.resolve(); set({ suspended: false }); return controller.load(1); },
    changeDraft(patch: Partial<PdfState["draft"]>) {
      if (write() && !state.pending) set({ draft: { ...state.draft, ...patch }, binding: null });
    },
    selectFile(file: PdfUpload | null) {
      if (write() && !state.pending) set({ file: file ? validateUpload(file) : null, binding: null, error: "" });
    },
    upload(file: File, fromPicker = false) {
      if (fromPicker && state.suspended && !state.denied && !disposed) set({ suspended: false });
      if (!write() || state.pending || !options.upload) return Promise.resolve();
      if (!file.size || file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name)) {
        set({ error: "请选择不超过 5MB 的文字 PDF。" }); return Promise.resolve();
      }
      return run("上传原文件", async (_signal, active) => {
        const uploaded = await options.upload!(file);
        if (active()) set({ file: validateUpload(uploaded), binding: null, notice: "原文件已上传，请核对资料编号和标题后导入。" });
      });
    },
    submit() {
      if (!write() || state.pending || !state.file || !state.draft.title.trim() || !/^[a-z0-9][a-z0-9._-]{1,79}$/.test(state.draft.documentCode)) return Promise.resolve();
      return run("解析并导入", async (signal, active) => {
        const input = state.binding ?? { fileAssetId: state.file!.id, documentCode: state.draft.documentCode,
          title: state.draft.title.trim(), idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))() };
        set({ binding: input, source: null, selected: null });
        const result = await api.create(scope.enterpriseId, input, signal);
        if (active()) set({ selected: validateImport(result, scope), list: null,
          notice: result.idempotentReplay ? "已读取同一导入请求的结果。可重新核验原文。" : "PDF 已导入原知识库。可重新核验原文或进入企业资料检索。" });
      });
    },
    load(page = state.page) {
      if (!permitted() || state.pending || !Number.isSafeInteger(page) || page < 1 || page > 10000) return Promise.resolve();
      set({ page, list: null, selected: null, source: null });
      return run("读取本人导入记录", async (signal, active) => {
        const result = await api.list(scope.enterpriseId, page, 20, signal);
        if (active()) set({ list: validatePage(result, scope, page, 20) });
      });
    },
    open(id: string) {
      if (!permitted() || state.pending) return Promise.resolve();
      set({ source: null, selected: null });
      return run("核验不可变来源", async (signal, active) => {
        const raw = await api.read(scope.enterpriseId, id, signal);
        if (!active()) return;
        const detail = validateImport(raw, scope, id), source = await api.source(scope.enterpriseId, id, signal);
        if (active()) set({ selected: detail, source: validateSource(source, scope, detail), sourcePage: 1 });
      });
    },
    page(page: number) { if (permitted() && state.source && !state.pending && Number.isSafeInteger(page) && page >= 1 && page <= state.source.pageCount) set({ sourcePage: page }); },
    closeSource() { set({ source: null, selected: null }); },
  };
  return controller;
}
export type PdfController = ReturnType<typeof createPdfController>;
