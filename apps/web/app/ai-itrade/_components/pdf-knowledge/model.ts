import type { PdfImport, PdfImportPage, PdfSource, PdfUpload } from "./types";
const invalid = (): never => { throw new Error("PDF_CONTRACT_INVALID"); };
const object = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max ? v : invalid();
const integer = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : invalid();
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : invalid();
export function validateUpload(value: unknown): PdfUpload {
  const v = object(value); uuid(v.id); text(v.originalName, 512);
  if (v.mimeType !== "application/pdf" || v.status !== "active") invalid();
  integer(v.size, 1, 5 * 1024 * 1024); return v as PdfUpload;
}
export function validateImport(value: unknown, scope: { enterpriseId: string; memberId: string }, id?: string): PdfImport {
  const v = object(value); uuid(v.id);
  if ((id && v.id !== id) || v.enterpriseId !== scope.enterpriseId || v.memberId !== scope.memberId || v.actorMemberId !== scope.memberId) invalid();
  text(v.projectId, 128); text(v.workspaceId, 128); text(v.documentId, 128); text(v.documentCode, 80); text(v.title, 160);
  if (!/^[a-z0-9]{20,32}$/.test(String(v.documentId))) invalid();
  integer(v.sourceRevision, 1, Number.MAX_SAFE_INTEGER); integer(v.pageCount, 1, 20);
  if (v.parserVersion !== "pdfjs-dist@6.5.438" || typeof v.idempotentReplay !== "boolean" || !Number.isFinite(Date.parse(text(v.createdAt, 40)))) invalid();
  const file = object(v.file); uuid(file.id); text(file.originalName, 512); integer(file.size, 1, 5 * 1024 * 1024);
  if (file.mimeType !== "application/pdf" || !/^[a-f0-9]{64}$/.test(String(file.checksum))) invalid();
  if (!Array.isArray(v.pages) || v.pages.length !== v.pageCount) invalid();
  let end = 0;
  (v.pages as unknown[]).forEach((raw, index) => {
    const p = object(raw); if (p.page !== index + 1) invalid();
    if (index === 0 && p.start !== 0) invalid();
    const start = integer(p.start, end, 50000); end = integer(p.end, start, 50000);
  });
  return v as PdfImport;
}
export function validatePage(value: unknown, scope: { enterpriseId: string; memberId: string }, page: number, pageSize: number): PdfImportPage {
  const v = object(value);
  if (v.page !== page || v.pageSize !== pageSize || !Array.isArray(v.items) || v.items.length > pageSize) invalid();
  const total = integer(v.total, 0, Number.MAX_SAFE_INTEGER), items = v.items as unknown[];
  if (items.length !== Math.min(pageSize, Math.max(0, total - (page - 1) * pageSize))) invalid();
  const imports = items.map(item => validateImport(item, scope));
  if (new Set(imports.map(item => item.id)).size !== imports.length) invalid();
  return { items: imports, total, page, pageSize };
}
export function validateSource(value: unknown, scope: { enterpriseId: string; memberId: string }, selected: PdfImport): PdfSource {
  const v = validateImport(value, scope, selected.id) as PdfSource;
  if (typeof v.content !== "string" || !v.content.trim() || v.content !== v.content.trim() || v.content.length > 50000 || new TextEncoder().encode(v.content).length > 65536) invalid();
  if (v.documentId !== selected.documentId || v.sourceRevision !== selected.sourceRevision || v.file.checksum !== selected.file.checksum ||
    v.file.id !== selected.file.id || v.title !== selected.title || v.documentCode !== selected.documentCode || v.workspaceId !== selected.workspaceId ||
    v.projectId !== selected.projectId || JSON.stringify(v.pages) !== JSON.stringify(selected.pages) ||
    v.pages.some(page => page.end > v.content.length) || v.pages[v.pages.length - 1].end !== v.content.length) invalid();
  return v;
}
export function pdfFailure(error: unknown): { denied: boolean; message: string } {
  const e = error && typeof error === "object" ? error as { status?: number; code?: string; message?: string; error?: { code?: string } } : {};
  const code = e.code ?? e.error?.code ?? e.message ?? "";
  const reasons: Record<string, string> = {
    PDF_BYTES_LIMIT: "PDF 文件超过允许的字节上限（最多 5MB）。", PDF_PAGE_LIMIT: "PDF 超过允许的页数上限（最多 20 页）。",
    PDF_CHARACTER_LIMIT: "提取正文超过允许的字符上限（最多 50000 个 UTF-16 字符）。", PDF_CONTENT_BYTES_LIMIT: "提取正文超过原知识库 64KiB UTF-8 上限。",
    PDF_ENCRYPTED: "PDF 已加密，请提供未加密的文字 PDF。", PDF_DAMAGED: "PDF 已损坏或格式不完整。",
    PDF_NO_TEXT: "PDF 没有可提取文字，扫描件需要另行处理。", PDF_TIMEOUT: "PDF 解析超过 10 秒，请更换文件后重试。",
    PDF_RESOURCE_LIMIT: "PDF 超过解析资源上限。", PDF_INVALID_FILE: "原文件类型、校验和或字节校验失败。",
    PDF_BUSY: "当前 PDF 解析繁忙，请稍后重试。", PDF_OWNER_UNAVAILABLE: "PDF 导入接口尚未接线，当前不可用。",
    PDF_CONTRACT_INVALID: "来源响应校验失败，请刷新并重新核验。",
  };
  const denied = [401, 403].includes(Number(e.status));
  return { denied, message: denied ? "当前会话或资料管理权限已失效，请重新进入。" : reasons[code] ??
    (e.status === 409 ? "请求或来源发生冲突，请核对原请求；已保留待导入信息。" : "资料暂不可用，请刷新后重试；已保留待导入信息。") };
}
