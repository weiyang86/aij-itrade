import { ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PDF_PARSER_VERSION, effectivePdfLimits } from "../pdf-knowledge/pdf-parser";
import type { PdfExtraction, PdfFile, PdfLimits } from "../pdf-knowledge/types";
import type { TradePdfDetail, TradePdfStoredSource, TradePdfSummary } from "./types";

export const tradePdfHash = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
export const tradePdfUnavailable = () => new ServiceUnavailableException({ code: "PDF_OWNER_UNAVAILABLE" });
export const TRADE_PDF_LIMITS: PdfLimits = Object.freeze({ maxBytes: 5 * 1024 * 1024, maxPages: 20, maxCharacters: 60_000, maxContentBytes: 180_000 });
export function tradePdfLimits(owner: Partial<PdfLimits> = {}): PdfLimits {
  return Object.freeze(Object.fromEntries(Object.entries(TRADE_PDF_LIMITS).map(([key, maximum]) => {
    const requested = owner[key as keyof PdfLimits];
    if (requested !== undefined && (!Number.isSafeInteger(requested) || requested < 1)) throw tradePdfUnavailable();
    return [key, Math.min(requested ?? maximum, maximum)];
  })) as unknown as PdfLimits);
}
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const validText = (v: string) => !v.includes("\0") && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v);
const boundary = (s: string, i: number) => !(i > 0 && i < s.length && /[\uD800-\uDBFF]/.test(s[i - 1]) && /[\uDC00-\uDFFF]/.test(s[i]));
export function serializeTradePdfFile(file: PdfFile): PdfFile {
  if (!file || !validId(file.id) || typeof file.originalName !== "string" || !file.originalName.trim() || file.originalName.length > 1024
    || !validText(file.originalName) || file.mimeType !== "application/pdf" || !Number.isSafeInteger(file.size) || file.size < 1
    || file.size > effectivePdfLimits().maxBytes || !/^[0-9a-f]{64}$(?![\s\S])/.test(file.checksum)) throw tradePdfUnavailable();
  return { id: file.id, originalName: file.originalName, mimeType: file.mimeType, size: file.size, checksum: file.checksum };
}
/** Validate every UTF-16 position against exact untruncated content, including blank pages/separators. */
export function validateTradePdfExtraction(value: PdfExtraction, ownerLimits: Partial<PdfLimits> = {}): void {
  const limits = tradePdfLimits(ownerLimits);
  if (!value || typeof value.content !== "string" || !value.content.trim() || value.content !== value.content.trim() || !validText(value.content)
    || value.content.length > limits.maxCharacters || Buffer.byteLength(value.content, "utf8") > limits.maxContentBytes
    || value.parserVersion !== PDF_PARSER_VERSION || !Number.isSafeInteger(value.pageCount) || value.pageCount < 1 || value.pageCount > limits.maxPages
    || !Array.isArray(value.pages) || value.pages.length !== value.pageCount) throw tradePdfUnavailable();
  let end = 0;
  value.pages.forEach((range, index) => {
    if (!range || range.page !== index + 1 || !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end)
      || range.start < end || range.end < range.start || range.end > value.content.length || (!index && range.start !== 0)
      || !/^(?:\n\n)?$/.test(value.content.slice(end, range.start)) || !boundary(value.content, range.start) || !boundary(value.content, range.end)) throw tradePdfUnavailable();
    end = range.end;
  });
  if (end !== value.content.length) throw tradePdfUnavailable();
}
export function serializeTradePdfSummary(value: TradePdfStoredSource): TradePdfSummary {
  validateTradePdfExtraction(value);
  if (!validId(value.id) || !validId(value.recordId) || !validId(value.enterpriseId) || !Number.isSafeInteger(value.sourceRevision)
    || value.sourceRevision < 1 || value.sourceRevision > 2_147_483_646
    || !["contract", "invoice", "packing-list", "customs", "other"].includes(value.documentType)
    || typeof value.synthetic !== "boolean" || typeof value.idempotentReplay !== "boolean"
    || typeof value.createdAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.createdAt)
    || !Number.isFinite(Date.parse(value.createdAt)) || new Date(value.createdAt).toISOString() !== value.createdAt
    || tradePdfHash(value.content) !== value.contentChecksum) throw tradePdfUnavailable();
  return { id: value.id, recordId: value.recordId, enterpriseId: value.enterpriseId, sourceRevision: value.sourceRevision,
    documentType: value.documentType, file: serializeTradePdfFile(value.file), parserVersion: value.parserVersion, pageCount: value.pageCount,
    pages: value.pages.map(p => ({ page: p.page, start: p.start, end: p.end })), createdAt: value.createdAt,
    synthetic: value.synthetic, idempotentReplay: value.idempotentReplay };
}
export function serializeTradePdfDetail(value: TradePdfStoredSource): TradePdfDetail {
  return { ...serializeTradePdfSummary(value), content: value.content };
}
