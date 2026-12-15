import { activeSource, createEmptyTradeWorkbenchValue, validateTradeFiles } from "./model";
import { displayFileName } from "../file-display-name";
import type { TradeWorkbenchValue } from "./types";
import type { ManualTradeDraft, SavedTradeDocument, SavedTradeVersion, TradeDocumentsApi, TradeDocumentsPage, TradeFileDescriptor, TradeFileDownload, TradeUpload, TradeUploadProgress, TradeUploadAttempt } from "./documents-types";
import type { TradePdfCreateInput, TradePdfImportApi, TradePdfPreview } from "../trade-pdf-import/types";

export type DocumentsState = {
  page: TradeDocumentsPage; active: SavedTradeDocument | null; value: TradeWorkbenchValue;
  pendingFile: TradeFileDescriptor | null; versions: SavedTradeVersion[]; dirty: boolean;
  busy: "list" | "read" | "save" | "delete" | "upload" | "extract" | "versions" | "download" | null;
  error: string; notice: string; conflict: boolean;
  uploadProgress: TradeUploadProgress | null;
  uploadAttempt: TradeUploadAttempt | null;
};
export type TradeRestoreBoundary = Readonly<{ enterpriseId: string; recordId: string | null; revision: number | null; generation: number }>;
const blank = (): TradeWorkbenchValue => ({ ...createEmptyTradeWorkbenchValue(), inputMode: "text" });
function documentValue(document: Pick<SavedTradeDocument, "id" | "file" | "sourceMode" | "draft" | "step">): TradeWorkbenchValue {
  const value = blank();
  return { ...value, step: document.step, inputMode: document.sourceMode === "file" ? "document" : "text",
    selectedDocumentId: document.sourceMode === "file" ? document.id : null,
    textDraft: document.sourceMode === "text" ? document.draft : value.textDraft,
    documents: document.sourceMode === "file" ? [{ id: document.id, name: document.file ? displayFileName(document.file.originalName) : "原文件不可用",
      sizeLabel: document.file ? `${document.file.size.toLocaleString()} 字节` : undefined, draft: document.draft }] : [] };
}
function errorInfo(error: unknown): { status?: number; code?: string } {
  return error && typeof error === "object" ? error as { status?: number; code?: string } : {};
}
function errorMessage(error: unknown): string {
  const { status, code } = errorInfo(error);
  if (status === 401) return "登录已失效，请重新登录后从文档列表读取已保存文档。";
  if (status === 403) return "当前企业或文档的操作权限已失效，请刷新企业授权。";
  if (status === 409 || code === "VERSION_CONFLICT") return "版本冲突：系统已有新版本。本页草稿仍保留，请重新读取最新版本后复核。";
  if (status === 404) return "文档或原文件当前不可用，请刷新列表或稍后重试。";
  if (status === 400) return "内容未通过校验，请检查原文、人工字段及长度后重试。";
  return "请求失败，尚未确认本次操作成功。请检查连接后重试。";
}

/** In-memory UI controller only. Every saved state comes from an awaited server response. */
const DOCUMENT_PAGE_SIZE = 5;

export class TradeDocumentsSession {
  private listeners = new Set<() => void>();
  private generation = 0;
  private uploadAbort: AbortController | null = null;
  private extraction: { input: TradePdfCreateInput; preview: TradePdfPreview } | null = null;
  private state: DocumentsState = { page: { items: [], total: 0, page: 1, pageSize: DOCUMENT_PAGE_SIZE }, active: null,
    value: blank(), pendingFile: null, versions: [], dirty: false, busy: null, error: "", notice: "", conflict: false, uploadProgress: null, uploadAttempt: null };
  constructor(private readonly api: TradeDocumentsApi, private readonly enterpriseId: string,
    private readonly uploadFile?: TradeUpload, private readonly onDownload?: (file: TradeFileDownload) => void) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  invalidate = () => {
    this.generation++;
    this.uploadAbort?.abort(); this.uploadAbort = null;
    this.patch({ busy: null, ...(this.state.busy === "upload" && this.state.uploadAttempt
      ? { uploadAttempt: { ...this.state.uploadAttempt, phase: "cancelled" } } : {}) });
  };
  private patch(patch: Partial<DocumentsState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener()); }
  private async run<T>(busy: NonNullable<DocumentsState["busy"]>, operation: () => Promise<T>, success: (value: T) => void) {
    if (this.state.busy) return;
    const generation = ++this.generation;
    this.patch({ busy, error: "", notice: "" });
    try {
      const result = await operation();
      if (generation === this.generation) success(result);
    } catch (error) {
      if (generation !== this.generation) return;
      const { status, code } = errorInfo(error);
      const cancelled = code === "UI_RESPONSE_STALE" || busy === "upload" && error instanceof Error && error.name === "AbortError";
      if (busy === "upload" && this.state.uploadAttempt) this.patch({ uploadAttempt: { ...this.state.uploadAttempt, phase: cancelled ? "cancelled" : "failed" } });
      if (cancelled) { this.patch({ notice: code === "UI_RESPONSE_STALE" ? "本次取回因会话重新核验而取消，请重试。未保存输入仍保留。"
        : "本次上传已中止，尚未确认成功。请重新选择文件重试。" }); return; }
      // A 403 can revoke only operate while view remains valid. The host revalidates
      // identity/view and unmounts on lost access; keep this account's unsaved input.
      const denied = status === 401;
      this.patch({ error: errorMessage(error), conflict: status === 409 || code === "VERSION_CONFLICT",
        ...(denied ? { active: null, page: { ...this.state.page, items: [], total: 0 }, versions: [], value: blank(), pendingFile: null, dirty: false, uploadAttempt: null, uploadProgress: null }
          : this.state.pendingFile ? { notice: `文件已上传但未关联（${this.state.pendingFile.id}），可使用同一文件重试保存，无需再次上传。` } : {}) });
    } finally { if (generation === this.generation) this.patch({ busy: null }); }
  }
  private apply(document: SavedTradeDocument) {
    if (document.enterpriseId !== this.enterpriseId) throw new Error("Invalid enterprise response");
    const sameFile = document.file && document.file.id === (this.state.pendingFile ?? this.state.active?.file)?.id;
    this.patch({ active: document, value: documentValue(document), pendingFile: null, dirty: false, conflict: false, versions: [],
      ...(!sameFile ? { uploadAttempt: null, uploadProgress: null } : {}) });
  }
  load = (page = this.state.page.page) => this.run("list", async () => {
    const result = await this.api.list(this.enterpriseId, page, DOCUMENT_PAGE_SIZE);
    const lastPage = Math.max(1, Math.ceil(result.total / DOCUMENT_PAGE_SIZE));
    return page > lastPage && !result.items.length ? this.api.list(this.enterpriseId, lastPage, DOCUMENT_PAGE_SIZE) : result;
  }, result => {
    if (result.items.some(item => item.enterpriseId !== this.enterpriseId)) throw new Error("Invalid enterprise response");
    this.patch({ page: result });
  });
  open = (id: string, discard = false) => {
    if (this.state.dirty && !discard) { this.patch({ error: "请先保存或明确放弃当前未保存的草稿，再打开其他文档。" }); return Promise.resolve(); }
    return this.run("read", () => this.api.read(this.enterpriseId, id), result => { this.apply(result); });
  };
  newDocument = () => {
    if (this.state.busy) return;
    if (this.state.dirty) { this.patch({ error: "请先保存或放弃当前未保存的草稿，再新建文档。" }); return; }
    this.patch({ active: null, value: blank(), pendingFile: null, versions: [], dirty: false, error: "", notice: "", conflict: false, uploadAttempt: null, uploadProgress: null });
  };
  discard = () => {
    if (this.state.busy) return;
    if (this.state.active) { this.patch({ value: documentValue(this.state.active), dirty: false, error: "", conflict: false, notice: "已放弃本页未保存更改。" }); }
    else { this.patch({ value: blank(), pendingFile: null, dirty: false, error: "", notice: "已放弃本页草稿；已上传文件仍由底座个人文件管理。", conflict: false, uploadAttempt: null, uploadProgress: null }); }
  };
  removeUploaded = () => {
    if (this.state.busy || this.state.active || !this.state.pendingFile) return;
    this.patch({ pendingFile: null, value: blank(), versions: [], dirty: false, error: "", conflict: false, uploadAttempt: null, uploadProgress: null,
      notice: "已移除本次文件输入，可重新选择或上传。原上传文件仍保留在个人文件中。" });
  };
  delete = (document: SavedTradeDocument) => {
    if (this.state.busy || this.state.dirty || !this.api.delete) return Promise.resolve();
    if (document.enterpriseId !== this.enterpriseId) return Promise.resolve();
    const selected = this.state.page.items.find(item => item.id === document.id && item.revision === document.revision)
      ?? (this.state.active?.id === document.id && this.state.active.revision === document.revision ? this.state.active : null);
    if (!selected) return Promise.resolve();
    let deleted = false;
    return this.run("delete", () => this.api.delete!(document.id, { enterpriseId: this.enterpriseId, expectedRevision: document.revision }), result => {
      if (result.id !== document.id || result.enterpriseId !== this.enterpriseId || result.revision !== document.revision || result.status !== "archived") {
        throw new Error("Invalid deletion response");
      }
      const current = this.state.page;
      const total = Math.max(0, current.total - 1);
      this.patch({ page: { ...current, items: current.items.filter(item => item.id !== document.id), total,
        page: Math.min(current.page, Math.max(1, Math.ceil(total / current.pageSize))) },
        ...(this.state.active?.id === document.id ? { active: null, value: blank(), pendingFile: null, versions: [], dirty: false, conflict: false, uploadAttempt: null, uploadProgress: null } : {}),
        notice: "文档已从可选列表移除。可新建文档或重新上传；历史版本和原文件按系统记录保留。" });
      deleted = true;
    }).then(async () => {
      if (!deleted) return;
      const notice = this.state.notice;
      await this.load();
      if (!this.state.error && !this.state.busy) this.patch({ notice });
    });
  };
  change = (value: TradeWorkbenchValue) => {
    if (this.state.busy) return;
    const sourceMode = this.state.active?.sourceMode ?? (this.state.pendingFile ? "file" : null);
    if (sourceMode && value.inputMode !== (sourceMode === "file" ? "document" : "text")) return;
    const snapshot = (item: TradeWorkbenchValue) => JSON.stringify({ step: item.step, inputMode: item.inputMode,
      selectedDocumentId: item.selectedDocumentId, draft: activeSource(item)?.draft });
    this.patch({ value, dirty: this.state.dirty || snapshot(value) !== snapshot(this.state.value), notice: "", error: "",
      ...(!sourceMode && value.inputMode === "text" ? { uploadAttempt: null, uploadProgress: null } : {}) });
  };
  browse = (value: TradeWorkbenchValue) => {
    if (!this.state.busy) this.patch({ value: { ...this.state.value, step: value.step, resultTab: value.resultTab } });
  };
  upload = (files: readonly File[]) => {
    if (!this.uploadFile || this.state.active || this.state.pendingFile || this.state.busy) return Promise.resolve();
    if (this.state.value.textDraft.text.trim() || this.state.value.textDraft.fields.length) {
      this.patch({ error: "请先保存或放弃已有文本草稿，再上传另一份文档。" }); return Promise.resolve();
    }
    const validation = validateTradeFiles(files);
    if (files.length !== 1 || validation.rejected.length) { this.patch({ error: validation.rejected[0]?.reason ?? "每次仅选择一个文件创建贸易文档。" }); return Promise.resolve(); }
    const ticket = this.generation + 1;
    const controller = new AbortController();
    this.uploadAbort = controller;
    this.patch({ uploadProgress: null, uploadAttempt: { fileName: files[0].name, fileSize: files[0].size, phase: "preparing" },
      value: { ...this.state.value, inputMode: "document" } });
    return this.run("upload", () => this.uploadFile!(files[0], progress => {
      if (ticket === this.generation && this.state.busy === "upload" && this.state.uploadAttempt) this.patch({ uploadProgress: progress,
        uploadAttempt: { ...this.state.uploadAttempt, phase: progress.loaded === 0 && progress.total === null ? "preparing" : "uploading" } });
    }, controller.signal), file => {
      if (!file.id || file.status !== "active") throw new Error("File unavailable");
      const value = documentValue({ id: file.id, file, sourceMode: "file", draft: { documentType: "other", text: "", fields: [] }, step: 1 });
      this.patch({ pendingFile: file, value, dirty: true, uploadAttempt: { fileName: file.originalName, fileSize: file.size, phase: "uploaded" },
        notice: `文件已上传但未关联（${file.id}）。请保存到当前企业；文件未解析。` });
    }).finally(() => { if (this.uploadAbort === controller) this.uploadAbort = null; });
  };
  save = () => {
    const source = activeSource(this.state.value);
    if (!source || this.state.busy || this.state.conflict) return Promise.resolve();
    if (source.draft.fields.some(field => field.provenance !== "manual")) { this.patch({ error: "只能保存人工录入或人工更正的字段。" }); return Promise.resolve(); }
    const draft: ManualTradeDraft = { documentType: source.draft.documentType, text: source.draft.text,
      fields: source.draft.fields.map(field => ({ id: field.id, label: field.label, value: field.value, provenance: "manual" })) };
    const { active, pendingFile, value } = this.state;
    if (value.inputMode === "document" && !active && !pendingFile) { this.patch({ error: "请先完成真实文件上传。" }); return Promise.resolve(); }
    return this.run("save", () => active
      ? this.api.update(active.id, { enterpriseId: this.enterpriseId, expectedRevision: active.revision, draft, step: value.step })
      : this.api.create({ enterpriseId: this.enterpriseId, sourceMode: value.inputMode === "document" ? "file" : "text",
        ...(pendingFile ? { fileAssetId: pendingFile.id } : {}), draft, step: value.step }), result => {
      this.apply(result);
      this.patch({ notice: `已保存 · 版本 ${result.revision}。可刷新列表后重新读取。` });
    });
  };
  extractPdf = (pdf: TradePdfImportApi) => {
    const file = this.state.active?.file ?? this.state.pendingFile, source = activeSource(this.state.value);
    if (!file || file.mimeType !== "application/pdf" || !source || source.draft.text.trim() || source.draft.fields.length || this.state.busy || this.state.conflict
      || this.state.active && this.state.dirty) return Promise.resolve();
    const documentType = source.draft.documentType;
    return this.run("extract", async () => {
      if (!this.extraction || this.extraction.input.fileAssetId !== file.id || this.extraction.input.documentType !== documentType) {
        const preview = await pdf.preview({ enterpriseId: this.enterpriseId, fileAssetId: file.id, documentType });
        if (preview.file.id !== file.id || preview.documentType !== documentType || !preview.content.trim()) throw new Error("Invalid PDF source");
        this.extraction = { preview, input: { enterpriseId: this.enterpriseId, fileAssetId: file.id, documentType,
          expectedChecksum: preview.file.checksum, idempotencyKey: crypto.randomUUID() } };
      }
      const binding = this.extraction;
      const imported = await pdf.create(binding.input);
      if (imported.enterpriseId !== this.enterpriseId || imported.file.id !== file.id || imported.documentType !== documentType
        || imported.file.checksum !== binding.input.expectedChecksum) throw new Error("Invalid PDF import");
      const document = await this.api.read(this.enterpriseId, imported.recordId);
      if (document.id !== imported.recordId || document.revision < imported.sourceRevision || document.file?.id !== file.id
        || document.draft.documentType !== documentType || document.draft.text !== binding.preview.content) throw new Error("Invalid saved PDF source");
      return document;
    }, document => {
      this.apply(document);
      this.patch({ value: { ...this.state.value, step: 2 }, notice: "原文已提取并保存。请点击识别文档开始 AI 处理；原文件没有重复上传，旧记录仍保留。" });
    });
  };
  versions = () => {
    const active = this.state.active;
    if (!active) return Promise.resolve();
    return this.run("versions", () => this.api.versions(this.enterpriseId, active.id), versions => { this.patch({ versions }); });
  };
  restoreBoundary = (): TradeRestoreBoundary => Object.freeze({ enterpriseId: this.enterpriseId,
    recordId: this.state.active?.id ?? null, revision: this.state.active?.revision ?? null, generation: this.generation });
  /** A UI lease only. Server authorization/CAS remain the original API owner. */
  restoreSelected = (version: SavedTradeVersion, boundary: TradeRestoreBoundary, operateAllowed: boolean): boolean => {
    const live = this.restoreBoundary();
    if (!operateAllowed || Object.keys(live).some(key => live[key as keyof TradeRestoreBoundary] !== boundary[key as keyof TradeRestoreBoundary])) return false;
    return this.restore(version);
  };
  restore = (version: SavedTradeVersion): boolean => {
    if (!this.state.active || this.state.busy || this.state.dirty || this.state.conflict) return false;
    // Versions have no record ID in the original DTO. Accept only an exact
    // snapshot still present in this current record's authorized history.
    const selected = this.state.versions.find(row => row.revision === version.revision && JSON.stringify(row) === JSON.stringify(version));
    if (!selected) return false;
    this.patch({ value: documentValue({ ...this.state.active, draft: version.draft, step: version.step }), dirty: true, error: "",
      notice: `版本 ${version.revision} 已载入本页人工草稿，尚未保存。保存后将新增版本。` });
    return true;
  };
  download = () => {
    const active = this.state.active;
    if (!active?.file) return Promise.resolve();
    return this.run("download", () => this.api.download(this.enterpriseId, active.id), file => {
      if (!this.onDownload) throw new Error("Download host unavailable");
      this.onDownload(file); this.patch({ notice: "原文件已取回。" });
    });
  };
}
