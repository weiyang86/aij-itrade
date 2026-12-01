import { createHash } from "node:crypto";
import { knowledgeTerms } from "../../aij-ai/ai-knowledge-retrieval";
import { CHUNKER_VERSION, type PageRange, type SourceSelector, type StoredChunk } from "./types";

export const INDEX_LIMITS = Object.freeze({ target: 800, overlap: 120, maxSourceUnits: 50000, maxChunks: 100, maxPages: 20, maxIndexes: 500 });
export class ChunkInputError extends Error {
  constructor(readonly code: "SOURCE_LIMIT" | "SOURCE_INVALID" | "PAGE_RANGES_INVALID" | "CHUNK_LIMIT") { super(code); }
}
export const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export const wellFormed = (text: string) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text);
export function boundary(content: string, position: number): boolean {
  return position >= 0 && position <= content.length && !(position > 0 && position < content.length
    && content.charCodeAt(position - 1) >= 0xd800 && content.charCodeAt(position - 1) <= 0xdbff
    && content.charCodeAt(position) >= 0xdc00 && content.charCodeAt(position) <= 0xdfff);
}
export function sourceKey(source: SourceSelector): string {
  // Source revision belongs to each attempt; CAS sequence spans revisions of the same original binding.
  return digest(JSON.stringify([source.kind, source.documentId, source.publicationId]));
}
export function chunkId(source: SourceSelector, contentDigest: string, start: number, end: number): string {
  const bytes = createHash("sha256").update(JSON.stringify([source.kind, source.documentId, source.sourceRevision,
    source.publicationId, contentDigest, CHUNKER_VERSION, start, end])).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50; bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytes.subarray(0, 16).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function validatePages(content: string, pages: readonly PageRange[]) {
  if (!Array.isArray(pages) || pages.length > INDEX_LIMITS.maxPages) throw new ChunkInputError("PAGE_RANGES_INVALID");
  let previousEnd = 0, previousPage = 0;
  for (const p of pages) {
    if (!p || !Number.isSafeInteger(p.page) || p.page <= previousPage || p.page > INDEX_LIMITS.maxPages
      || !Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end) || p.start < previousEnd || p.end < p.start
      || !boundary(content, p.start) || !boundary(content, p.end)) throw new ChunkInputError("PAGE_RANGES_INVALID");
    previousEnd = p.end; previousPage = p.page;
  }
}
/** Pure, deterministic UTF16 positions. No normalization of original text, no truncation or IO. */
export function chunkSource(content: string, source: SourceSelector, contentDigest: string, pages: readonly PageRange[] = []): readonly StoredChunk[] {
  if (typeof content !== "string" || !content.trim() || !wellFormed(content) || content.includes("\0") || digest(content) !== contentDigest)
    throw new ChunkInputError("SOURCE_INVALID");
  if (content.length > INDEX_LIMITS.maxSourceUnits) throw new ChunkInputError("SOURCE_LIMIT");
  validatePages(content, pages);
  const paragraphs: { ordinal: number; start: number; end: number }[] = [];
  let from = 0;
  for (const match of content.matchAll(/(?:\r?\n)[\t ]*(?:\r?\n)+/g)) {
    paragraphs.push({ ordinal: paragraphs.length + 1, start: from, end: match.index }); from = match.index + match[0].length;
  }
  paragraphs.push({ ordinal: paragraphs.length + 1, start: from, end: content.length });
  const chunks: StoredChunk[] = [];
  let start = 0;
  while (start < content.length) {
    let end = Math.min(start + INDEX_LIMITS.target, content.length);
    if (!boundary(content, end)) end--;
    chunks.push({ id: chunkId(source, contentDigest, start, end), ordinal: chunks.length + 1, start, end,
      terms: knowledgeTerms(content.slice(start, end)),
      pages: pages.filter(p => p.end > p.start && p.start < end && p.end > start).map(p => ({ page: p.page, start: Math.max(start, p.start), end: Math.min(end, p.end) })),
      paragraphs: paragraphs.filter(p => p.start < end && p.end > start).map(p => p.ordinal) });
    if (chunks.length > INDEX_LIMITS.maxChunks) throw new ChunkInputError("CHUNK_LIMIT");
    if (end === content.length) break;
    start = end - INDEX_LIMITS.overlap;
    if (!boundary(content, start)) start--;
  }
  return chunks;
}
