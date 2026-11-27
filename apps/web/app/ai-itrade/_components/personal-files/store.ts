import type { FilePage, FileRow, PersonalFilesApi } from "./types";

// Mirrors client-files.dto.ts; bytes/content and ownership are still validated by the server.
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const FILE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"] as const;
export const FILE_ACCEPT = FILE_MEDIA_TYPES.join(",");
export const statusLabels: Record<FileRow["status"], string> = { active: "可下载", missing: "文件缺失", corrupt: "校验失败" };

export type FilesSnapshot = {
  phase: "loading" | "ready" | "error" | "unauthorized" | "forbidden";
  items: FileRow[];
  total: number;
  page: number;
  pageSize: number;
  selected: File | null;
  uploading: boolean;
  downloading: string | null;
  error: string;
  notice: string;
};

const initial = (): FilesSnapshot => ({ phase: "loading", items: [], total: 0, page: 1, pageSize: 20,
  selected: null, uploading: false, downloading: null, error: "", notice: "" });

export function validateFile(file: Pick<File, "name" | "size" | "type">): string | null {
  if (!file.name.trim()) return "文件名不能为空，请重新选择文件。";
  if (!Number.isSafeInteger(file.size) || file.size <= 0) return "不能上传空文件，请重新选择。";
  if (file.size > MAX_FILE_BYTES) return "文件超过 5 MB，请选择较小的文件。";
  if (!(FILE_MEDIA_TYPES as readonly string[]).includes(file.type)) return "仅支持 JPEG、PNG、WebP、PDF 或纯文本文件。";
  return null;
}

export function sizeLabel(size: number): string {
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function isRow(value: unknown): value is FileRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<FileRow>;
  return typeof row.id === "string" && row.id.length > 0 && typeof row.originalName === "string" && row.originalName.length > 0
    && typeof row.mimeType === "string" && (FILE_MEDIA_TYPES as readonly string[]).includes(row.mimeType)
    && Number.isSafeInteger(row.size) && row.size! > 0 && row.size! <= MAX_FILE_BYTES
    && (row.status === "active" || row.status === "missing" || row.status === "corrupt")
    && typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt));
}

function isPage(value: FilePage, page: number, pageSize: number): boolean {
  return !!value && value.page === page && value.pageSize === pageSize && Number.isSafeInteger(value.total) && value.total >= 0
    && Array.isArray(value.items) && value.items.length <= pageSize && value.total >= value.items.length && value.items.every(isRow);
}

function failureStatus(error: unknown): number {
  // Structural compatibility with @aij/sdk ClientRequestFailure; never render raw server text.
  return error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 503;
}

function failureMessage(status: number, action: "list" | "upload" | "download"): string {
  if (status === 401) return "登录已失效，请重新登录后查看个人附件。";
  if (status === 403) return "当前账号无权访问个人附件，请联系管理员。";
  if (status === 413) return "文件超过 5 MB，请选择较小的文件。";
  if (status === 400 && action === "upload") return "文件未通过校验，请检查格式、内容和大小后重试。";
  if (status === 404 && action === "download") return "文件已不存在或不可下载，请刷新列表。";
  return action === "upload" ? "上传未完成，请检查网络后重试。" : action === "download" ? "下载未完成，请稍后重试或刷新列表。" : "暂时无法读取个人附件，请稍后刷新重试。";
}

/** Download only the authenticated Blob returned by the injected port. */
export function saveFileBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url; link.download = filename; link.rel = "noreferrer"; link.hidden = true;
    document.body.append(link); link.click();
  } finally {
    link.remove();
    // Let the browser consume the click before releasing its object URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Per-mount controller: stop invalidates every list/upload/download result, including late 401s. */
export function createPersonalFilesStore(api: PersonalFilesApi, options: { onUnauthorized?: () => void; saveBlob?: typeof saveFileBlob } = {}) {
  let snapshot = initial();
  let onUnauthorized = options.onUnauthorized;
  let active = false, epoch = 0, listSequence = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<FilesSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach(listener => listener());
  };
  const current = (token: number) => active && epoch === token;
  const allowed = () => active && snapshot.phase !== "unauthorized" && snapshot.phase !== "forbidden";
  const fail = (error: unknown, action: "list" | "upload" | "download") => {
    const status = failureStatus(error), message = failureMessage(status, action);
    if (status === 401 || status === 403) {
      epoch++; listSequence++;
      publish({ ...initial(), phase: status === 401 ? "unauthorized" : "forbidden", error: message });
      if (status === 401) { try { onUnauthorized?.(); } catch { /* state remains denied if the host callback fails */ } }
    } else {
      publish({ error: message, ...(action === "list" ? { phase: "error", items: [], total: 0 } : {}) });
    }
  };

  async function load(page = snapshot.page, pageSize = snapshot.pageSize): Promise<void> {
    if (!allowed() || snapshot.uploading || !Number.isInteger(page) || page < 1 || page > 10000 || ![10, 20, 50, 100].includes(pageSize)) return;
    const token = epoch, sequence = ++listSequence;
    publish({ phase: "loading", page, pageSize, items: [], total: 0, error: "" });
    try {
      const value = await api.list({ page, pageSize });
      if (!current(token) || sequence !== listSequence) return;
      if (!isPage(value, page, pageSize)) throw new TypeError("Invalid file page");
      const last = Math.max(1, Math.min(10000, Math.ceil(value.total / pageSize)));
      if (page > last) { await load(last, pageSize); return; }
      // Retain only the controller's public projection, never URLs, paths or storage metadata.
      const items = value.items.map(({ id, originalName, mimeType, size, status, createdAt }) => ({ id, originalName, mimeType, size, status, createdAt }));
      publish({ phase: "ready", items, total: value.total });
    } catch (error) { if (current(token) && sequence === listSequence) fail(error, "list"); }
  }

  function select(file: File | null): void {
    if (!allowed() || snapshot.phase !== "ready" || snapshot.uploading || snapshot.downloading) return;
    const error = file ? validateFile(file) : null;
    publish({ selected: error ? null : file, error: error ?? "", notice: "" });
  }

  async function upload(): Promise<void> {
    if (!allowed() || snapshot.phase !== "ready" || snapshot.uploading || snapshot.downloading || !snapshot.selected) return;
    const file = snapshot.selected, validation = validateFile(file);
    if (validation) { publish({ selected: null, error: validation }); return; }
    const token = epoch;
    publish({ uploading: true, error: "", notice: "" });
    try {
      const row = await api.upload(file);
      if (!current(token)) return;
      if (!isRow(row) || row.status !== "active") throw new TypeError("Invalid uploaded file");
      publish({ uploading: false, selected: null, notice: "上传成功，正在刷新个人附件列表。" });
      await load(1);
    } catch (error) { if (current(token)) fail(error, "upload"); }
    finally { if (current(token)) publish({ uploading: false }); }
  }

  async function download(id: string): Promise<void> {
    if (!allowed() || snapshot.phase !== "ready" || snapshot.uploading || snapshot.downloading) return;
    const row = snapshot.items.find(item => item.id === id);
    if (!row || row.status !== "active") return;
    const token = epoch;
    publish({ downloading: id, error: "", notice: "" });
    try {
      const blob = await api.download(row.id);
      if (!current(token)) return;
      if (!(blob instanceof Blob) || blob.size !== row.size || blob.size <= 0 || blob.size > MAX_FILE_BYTES) throw new TypeError("Invalid file Blob");
      (options.saveBlob ?? saveFileBlob)(blob, row.originalName);
      publish({ notice: "已交给浏览器下载，请查看浏览器的下载记录。" });
    } catch (error) { if (current(token)) fail(error, "download"); }
    finally { if (current(token)) publish({ downloading: null }); }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setOnUnauthorized(callback: (() => void) | undefined) { onUnauthorized = callback; },
    start() { active = true; epoch++; snapshot = initial(); return load(1); },
    stop() { active = false; epoch++; listSequence++; publish(initial()); },
    load, select, upload, download,
  };
}

export type PersonalFilesStore = ReturnType<typeof createPersonalFilesStore>;
