import type { TradeFileDescriptor } from "../trade-workbench/documents-types";
import type { TradePdfCreateInput, TradePdfDetail, TradePdfDocumentType, TradePdfFile, TradePdfPage, TradePdfPreview, TradePdfPreviewInput, TradePdfRange, TradePdfSummary } from "./types";

const invalid = (): never => { throw Object.assign(new Error("PDF_CONTRACT_INVALID"), { code: "PDF_CONTRACT_INVALID" }); };
const object = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const integer = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : invalid();
const text = (v: unknown, max: number): string => typeof v === "string" && !!v.trim() && v.length <= max && !v.includes("\0") && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v) ? v : invalid();
export const tradePdfId = (v: unknown): string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v) ? v : invalid();
export const documentTypes: Readonly<Record<TradePdfDocumentType, string>> = { contract: "合同", invoice: "发票", "packing-list": "装箱单", customs: "报关单", other: "其他" };
export const TRADE_PDF_CHARACTERS = 60_000;
export const TRADE_PDF_CONTENT_BYTES = 180_000;
export const documentType = (v: unknown): TradePdfDocumentType => typeof v === "string" && Object.hasOwn(documentTypes, v) ? v as TradePdfDocumentType : invalid();
const checksum = (v: unknown): string => typeof v === "string" && /^[0-9a-f]{64}$(?![\s\S])/.test(v) ? v : invalid();
function file(value: unknown): TradePdfFile {
  const v = object(value);
  if (v.mimeType !== "application/pdf") invalid();
  return { id: tradePdfId(v.id), originalName: text(v.originalName, 1024), mimeType: "application/pdf", size: integer(v.size, 1, 5 * 1024 * 1024), checksum: checksum(v.checksum) };
}
export function validateTradePdfUpload(value: unknown): TradeFileDescriptor {
  const v = object(value);
  if (v.mimeType !== "application/pdf" || v.status !== "active") invalid();
  return { id: tradePdfId(v.id), originalName: text(v.originalName, 1024), mimeType: "application/pdf", size: integer(v.size, 1, 5 * 1024 * 1024), status: "active" };
}
function extraction(value: Record<string, unknown>, withContent: boolean) {
  const pageCount = integer(value.pageCount, 1, 20);
  if (value.parserVersion !== "pdfjs-dist@6.5.438" || !Array.isArray(value.pages) || value.pages.length !== pageCount) invalid();
  let end = 0;
  const pages: TradePdfRange[] = (value.pages as unknown[]).map((raw, index) => {
    const v = object(raw), start = integer(v.start, end, TRADE_PDF_CHARACTERS);
    if (v.page !== index + 1 || (!index && start !== 0)) invalid();
    end = integer(v.end, start, TRADE_PDF_CHARACTERS); return { page: index + 1, start, end };
  });
  if (withContent) {
    const content = text(value.content, TRADE_PDF_CHARACTERS);
    if (content !== content.trim() || new TextEncoder().encode(content).length > TRADE_PDF_CONTENT_BYTES || end !== content.length) invalid();
    let previous = 0;
    const boundary = (i: number) => !(i > 0 && i < content.length && /[\uD800-\uDBFF]/.test(content[i - 1]) && /[\uDC00-\uDFFF]/.test(content[i]));
    for (const p of pages) {
      if (!/^(?:\n\n)?$/.test(content.slice(previous, p.start)) || !boundary(p.start) || !boundary(p.end)) invalid();
      previous = p.end;
    }
  }
  return { parserVersion: "pdfjs-dist@6.5.438", pageCount, pages };
}
export function validateTradePdfPreview(value: unknown, input: TradePdfPreviewInput): TradePdfPreview {
  const v = object(value), f = file(v.file), type = documentType(v.documentType);
  if (f.id !== input.fileAssetId || type !== input.documentType) invalid();
  return { ...extraction(v, true), content: v.content as string, file: f, documentType: type };
}
export function validateTradePdfSummary(value: unknown, enterpriseId: string, id?: string): TradePdfSummary {
  const v = object(value), createdAt = text(v.createdAt, 24);
  if (v.enterpriseId !== enterpriseId || (id !== undefined && v.id !== id) || typeof v.synthetic !== "boolean" || typeof v.idempotentReplay !== "boolean"
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(createdAt) || !Number.isFinite(Date.parse(createdAt)) || new Date(createdAt).toISOString() !== createdAt) invalid();
  return { id: tradePdfId(v.id), recordId: tradePdfId(v.recordId), enterpriseId: tradePdfId(v.enterpriseId), sourceRevision: integer(v.sourceRevision, 1, 2_147_483_646),
    documentType: documentType(v.documentType), file: file(v.file), ...extraction(v, false), createdAt, synthetic: v.synthetic as boolean, idempotentReplay: v.idempotentReplay as boolean };
}
export function validateTradePdfCreated(value: unknown, input: TradePdfCreateInput): TradePdfSummary {
  const result = validateTradePdfSummary(value, input.enterpriseId);
  if (result.file.id !== input.fileAssetId || result.file.checksum !== input.expectedChecksum || result.documentType !== input.documentType) invalid();
  return result;
}
export function validateTradePdfSource(value: unknown, enterpriseId: string, id: string, selected?: TradePdfSummary): TradePdfDetail {
  const v = object(value), result = validateTradePdfSummary(v, enterpriseId, id);
  extraction(v, true);
  if (selected && JSON.stringify(result) !== JSON.stringify(selected)) invalid();
  return { ...result, content: v.content as string };
}
export function validateTradePdfPage(value: unknown, enterpriseId: string, page: number, pageSize: number): TradePdfPage {
  const v = object(value), total = integer(v.total, 0, Number.MAX_SAFE_INTEGER);
  if (v.page !== page || v.pageSize !== pageSize || !Array.isArray(v.items) || v.items.length !== Math.min(pageSize, Math.max(0, total - (page - 1) * pageSize))) invalid();
  const items = (v.items as unknown[]).map(item => validateTradePdfSummary(item, enterpriseId));
  if (new Set(items.map(item => item.id)).size !== items.length) invalid();
  return { items, total, page, pageSize };
}
export const isTradePdfAbort = (error: unknown) => !!error && typeof error === "object" && "name" in error && error.name === "AbortError";
export function tradePdfFailure(error: unknown): { denied: boolean; conflict: boolean; message: string } {
  const e = error && typeof error === "object" ? error as { status?: number; code?: string } : {};
  const reasons: Record<string, string> = {
    PDF_CONTRACT_INVALID: "来源响应未通过校验，请重新核验原文件与页码。", PDF_BYTES_LIMIT: "PDF 超过 5MB 上限。", PDF_PAGE_LIMIT: "PDF 超过 20 页上限。",
    PDF_CHARACTER_LIMIT: "PDF 正文超过 6 万字符上限，请精简文件后重试；不会截断导入。", PDF_CONTENT_BYTES_LIMIT: "PDF 正文超过 180KB 文本上限，请精简文件后重试；不会截断导入。",
    PDF_ENCRYPTED: "请提供未加密的文字 PDF。", PDF_DAMAGED: "PDF 已损坏或格式不完整。", PDF_NO_TEXT: "未提取到文字，当前不支持扫描件 OCR。",
    PDF_TIMEOUT: "PDF 解析超时，请稍后重试。", PDF_RESOURCE_LIMIT: "PDF 超过解析资源上限。", PDF_INVALID_FILE: "原文件校验失败，请重新选择文件。",
    PDF_BUSY: "PDF 解析繁忙，请稍后重试。", PDF_OWNER_UNAVAILABLE: "原文件或贸易文档服务暂不可用。",
  };
  const denied = e.status === 401 || e.status === 403, conflict = e.status === 409;
  return { denied, conflict, message: denied ? "当前登录或企业权限已失效，请重新进入。" : conflict ? "原文件或导入请求发生冲突，已保留文件与分类；请重新提取核验后确认。" :
    reasons[e.code ?? ""] ?? (e.status === 404 ? "原文件或记录当前不可用，已保留待导入信息。" : "暂时无法完成请求，已保留待导入信息；可明确重试。") };
}
