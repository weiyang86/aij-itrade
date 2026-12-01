import { ServiceUnavailableException } from "@nestjs/common";
import { boundary, chunkId, digest, validatePages, wellFormed } from "./chunker";
import { INDEX_ID, ORIGINAL_ID, sourceSelector } from "./knowledge-index.dto";
import { CHUNKER_VERSION, type ChunkSource, type ChunkView, type IndexDetail, type IndexSummary, type Page, type PageInput, type ResolvedSource, type SourceSelector, type SourceSummary, type StoredChunk } from "./types";

const invalid = (): never => { throw new ServiceUnavailableException({ code: "KNOWLEDGE_INDEX_DATA_INVALID" }); };
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && wellFormed(v) && !v.includes("\0");
const integer = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const checksum = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export function sameSource(a: SourceSelector, b: SourceSelector) { return a.kind === b.kind && a.documentId === b.documentId && a.sourceRevision === b.sourceRevision && a.publicationId === b.publicationId; }
function selector(s: SourceSelector) { try { return sourceSelector(s); } catch { return invalid(); } }
export function projectSource(s: SourceSummary): SourceSummary {
  if (!s || !text(s.title, 160) || !s.title.trim() || !checksum(s.contentDigest) || typeof s.authorMemberId !== "string" || !ORIGINAL_ID.test(s.authorMemberId)
    || (s.fileId !== null && (typeof s.fileId !== "string" || !ORIGINAL_ID.test(s.fileId)))
    || (s.fileChecksum !== null && !checksum(s.fileChecksum)) || (s.parserVersion !== null && (!text(s.parserVersion, 128) || !s.parserVersion))
    || (s.fileId === null) !== (s.fileChecksum === null)
    || !Array.isArray(s.pages) || s.pages.length > 20 || (s.pages.length > 0 && !s.parserVersion)) return invalid();
  let end = 0, page = 0;
  for (const p of s.pages) {
    if (!p || !integer(p.page, page + 1, 20) || !integer(p.start, end, 50000) || !integer(p.end, p.start, 50000)) return invalid();
    end = p.end; page = p.page;
  }
  return { source: selector(s.source), title: s.title, contentDigest: s.contentDigest, authorMemberId: s.authorMemberId,
    fileId: s.fileId, fileChecksum: s.fileChecksum, parserVersion: s.parserVersion, pages: s.pages.map(p => ({ page: p.page, start: p.start, end: p.end })) };
}
export function resolvedSource(s: ResolvedSource, expected: SourceSelector): ResolvedSource {
  const summary = projectSource(s);
  if (!sameSource(summary.source, expected) || !text(s.content, 1000000) || !s.content.trim() || digest(s.content) !== summary.contentDigest) return invalid();
  try { validatePages(s.content, summary.pages); } catch { return invalid(); }
  return { ...summary, content: s.content };
}
export function projectIndex(s: IndexSummary, rebuild: boolean): IndexDetail {
  if (!s || !INDEX_ID.test(s.id) || !text(s.title, 160) || !s.title.trim() || !checksum(s.contentDigest)
    || !integer(s.indexVersion, 1, 2147483647) || s.chunkerVersion !== CHUNKER_VERSION || !["building", "ready", "failed"].includes(s.state)
    || typeof s.active !== "boolean" || !integer(s.chunkCount, 0, 100) || !date(s.createdAt) || !date(s.updatedAt)
    || (s.failureCode !== null && (!text(s.failureCode, 128) || !/^[A-Z_]+$/.test(s.failureCode)))
    || (s.state === "ready" ? s.chunkCount === 0 || s.failureCode !== null : s.chunkCount !== 0 || s.active || (s.state === "failed" ? !s.failureCode : s.failureCode !== null))) return invalid();
  return { id: s.id, source: selector(s.source), title: s.title, contentDigest: s.contentDigest, indexVersion: s.indexVersion,
    chunkerVersion: s.chunkerVersion, state: s.state, active: s.active, chunkCount: s.chunkCount, failureCode: s.failureCode,
    createdAt: s.createdAt, updatedAt: s.updatedAt, capabilities: { query: true, rebuild } };
}
export function projectChunk(c: StoredChunk, i: IndexSummary, s: ResolvedSource): ChunkView {
  if (!c || !integer(c.ordinal, 1, 100) || !integer(c.start, 0, 50000) || !integer(c.end, c.start + 1, Math.min(s.content.length, c.start + 800))
    || !boundary(s.content, c.start) || !boundary(s.content, c.end) || c.id !== chunkId(i.source, i.contentDigest, c.start, c.end)
    || !Array.isArray(c.pages) || c.pages.length > 20 || !Array.isArray(c.paragraphs) || c.paragraphs.some(p => !integer(p, 1, 50000))
    || c.paragraphs.some((p, n) => n > 0 && p <= c.paragraphs[n - 1])
    || !Array.isArray(c.terms) || c.terms.length > 800 || c.terms.some(t => !text(t, 1600))) return invalid();
  const pages = s.pages.filter(p => p.end > p.start && p.start < c.end && p.end > c.start).map(p => ({ page: p.page, start: Math.max(c.start, p.start), end: Math.min(c.end, p.end) }));
  // PostgreSQL JSONB reorders object keys; compare actual position values, not serialized key order.
  if (pages.length !== c.pages.length || pages.some((p, n) => p.page !== c.pages[n]?.page || p.start !== c.pages[n]?.start || p.end !== c.pages[n]?.end)) return invalid();
  return { id: c.id, indexId: i.id, indexVersion: i.indexVersion, source: selector(i.source), title: s.title, ordinal: c.ordinal,
    start: c.start, end: c.end, pages, paragraphs: [...c.paragraphs], excerpt: Array.from(s.content.slice(c.start, c.end)).slice(0, 400).join("") };
}
export function projectChunkSource(c: StoredChunk, i: IndexSummary, s: ResolvedSource): ChunkSource {
  return { ...projectChunk(c, i, s), content: s.content.slice(c.start, c.end), contentDigest: s.contentDigest,
    fileId: s.fileId, fileChecksum: s.fileChecksum, parserVersion: s.parserVersion };
}
export function projectPage<T>(items: readonly T[], input: PageInput): Page<T> {
  return { items: items.slice((input.page - 1) * input.pageSize, input.page * input.pageSize), total: items.length, page: input.page, pageSize: input.pageSize };
}
