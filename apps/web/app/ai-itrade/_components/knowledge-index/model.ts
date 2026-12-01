import type { BuildResult, ChunkSource, ChunkView, IndexDetail, Page, PageRange, SearchHit, SelectableSourceSummary, SourceSelector, SourceSummary } from "./types";

const invalid = (): never => { throw Object.assign(new Error("KNOWLEDGE_INDEX_CONTRACT_INVALID"), { code: "KNOWLEDGE_INDEX_CONTRACT_INVALID" }); };
export const object = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
export const integer = (v: unknown, min: number, max = 2147483647): number => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : invalid();
export function text(v: unknown, max: number, empty = false): string {
  if (typeof v !== "string" || (!empty && !v.trim()) || v.length > max || v.includes("\0") || !v.isWellFormed()) return invalid();
  return v;
}
export function ownerId(v: unknown): string { return typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v) ? v : invalid(); }
export function uuid(v: unknown): string { return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$(?![\s\S])/i.test(v) ? v : invalid(); }
const digest = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$(?![\s\S])/.test(v) ? v : invalid();
const nullable = <T>(v: unknown, parse: (v: unknown) => T): T | null => v === null ? null : parse(v);
function date(v: unknown): string { const s = text(v, 24); if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString() !== s) return invalid(); return s; }
function bool(v: unknown): boolean { return typeof v === "boolean" ? v : invalid(); }
export function validateSelector(value: unknown): SourceSelector {
  const v = object(value); if (v.kind !== "private" && v.kind !== "shared") return invalid();
  const publicationId = nullable(v.publicationId, uuid);
  if ((v.kind === "private") !== (publicationId === null)) return invalid();
  return { kind: v.kind, documentId: ownerId(v.documentId), sourceRevision: integer(v.sourceRevision, 1), publicationId };
}
export function sameSource(a: SourceSelector, b: SourceSelector): boolean { return sameBinding(a, b) && a.sourceRevision === b.sourceRevision; }
/** CAS is per document/kind/publication, across source revisions. */
export function sameBinding(a: SourceSelector, b: SourceSelector): boolean { return a.kind === b.kind && a.documentId === b.documentId && a.publicationId === b.publicationId; }
export const sourceKey = (s: SourceSelector) => JSON.stringify([s.kind, s.documentId, s.sourceRevision, s.publicationId]);
function ranges(value: unknown, start = 0, end = 50000, allowEmpty = true): readonly PageRange[] {
  if (!Array.isArray(value) || value.length > 20) return invalid();
  let lastPage = 0, lastEnd = start;
  return value.map(raw => { const p = object(raw); const page = integer(p.page, lastPage + 1, 20), from = integer(p.start, lastEnd, end), to = integer(p.end, from + (allowEmpty ? 0 : 1), end);
    lastPage = page; lastEnd = to; return { page, start: from, end: to }; });
}
function fileMetadata(v: Record<string, unknown>) {
  const file = { fileId: nullable(v.fileId, ownerId), fileChecksum: nullable(v.fileChecksum, digest), parserVersion: nullable(v.parserVersion, x => text(x, 128)) };
  if ((file.fileId === null) !== (file.fileChecksum === null)) return invalid();
  return file;
}
export function validateSourceSummary(value: unknown): SourceSummary {
  const v = object(value), file = fileMetadata(v), pages = ranges(v.pages);
  if (pages.length && !file.parserVersion) return invalid();
  return { source: validateSelector(v.source), title: text(v.title, 160), contentDigest: digest(v.contentDigest), authorMemberId: ownerId(v.authorMemberId), ...file, pages };
}
export function validateSelectableSource(value: unknown): SelectableSourceSummary {
  const v = object(value); return { ...validateSourceSummary(v), latestIndexVersion: nullable(v.latestIndexVersion, x => integer(x, 1)) };
}
export function validateIndex(value: unknown, id?: string): IndexDetail {
  const v = object(value); uuid(v.id); if (id && v.id !== id) return invalid();
  if (v.chunkerVersion !== "itrade-utf16/v1" || !["building", "ready", "failed"].includes(String(v.state))) return invalid();
  const count = integer(v.chunkCount, 0, 100), active = bool(v.active), failure = nullable(v.failureCode, x => {
    const s = text(x, 128); return /^[A-Z_]+$/.test(s) ? s : invalid(); });
  if (v.state === "ready" ? count === 0 || failure !== null : count !== 0 || active || (v.state === "failed" ? !failure : failure !== null)) return invalid();
  const capabilities = object(v.capabilities); if (capabilities.query !== true) return invalid(); bool(capabilities.rebuild);
  const createdAt = date(v.createdAt), updatedAt = date(v.updatedAt); if (updatedAt < createdAt) return invalid();
  return { id: v.id as string, source: validateSelector(v.source), title: text(v.title, 160), contentDigest: digest(v.contentDigest), indexVersion: integer(v.indexVersion, 1),
    chunkerVersion: "itrade-utf16/v1", state: v.state as IndexDetail["state"], active, chunkCount: count, failureCode: failure, createdAt, updatedAt,
    capabilities: { query: true, rebuild: capabilities.rebuild as boolean } };
}
export function validateBuild(value: unknown): BuildResult { const v = object(value); return { ...validateIndex(v), idempotentReplay: bool(v.idempotentReplay) }; }
export function validateChunk(value: unknown, index?: IndexDetail): ChunkView {
  const v = object(value), start = integer(v.start, 0, 49999), end = integer(v.end, start + 1, Math.min(50000, start + 800));
  const source = validateSelector(v.source), indexId = uuid(v.indexId), indexVersion = integer(v.indexVersion, 1), title = text(v.title, 160);
  if (index && (index.id !== indexId || index.indexVersion !== indexVersion || !sameSource(index.source, source) || index.title !== title)) return invalid();
  if (!Array.isArray(v.paragraphs) || v.paragraphs.length > 800) return invalid();
  let last = 0; const paragraphs = v.paragraphs.map(p => { last = integer(p, last + 1, 50000); return last; });
  return { id: uuid(v.id), indexId, indexVersion, source, title, ordinal: integer(v.ordinal, 1, 100), start, end,
    pages: ranges(v.pages, start, end, false), paragraphs, excerpt: text(v.excerpt, 1600, true) };
}
export function validateHit(value: unknown): SearchHit {
  const v = object(value); if (!Array.isArray(v.matchingTerms) || !v.matchingTerms.length || v.matchingTerms.length > 800 || typeof v.evidenceCoverage !== "number" || !Number.isFinite(v.evidenceCoverage) || v.evidenceCoverage < 0 || v.evidenceCoverage > 1) return invalid();
  const matchingTerms = v.matchingTerms.map(t => text(t, 1600)); if (new Set(matchingTerms).size !== matchingTerms.length) return invalid();
  return { ...validateChunk(v), matchingTerms, evidenceCoverage: v.evidenceCoverage };
}
export function validateChunkSource(value: unknown, selected?: ChunkView, index?: IndexDetail): ChunkSource {
  const v = object(value), chunk = validateChunk(v, index), content = text(v.content, 800, true), file = fileMetadata(v), contentDigest = digest(v.contentDigest);
  if (content.length !== chunk.end - chunk.start || (index && index.contentDigest !== contentDigest)
    || (chunk.pages.length && !file.parserVersion)) return invalid();
  if (chunk.excerpt !== Array.from(content).slice(0, 400).join("")) return invalid();
  // Search excerpt may be non-contiguous matching sentences. Bind positions, never pretend it is a slice.
  if (selected && ["id", "indexId", "indexVersion", "start", "end", "ordinal", "title"].some(k => chunk[k as keyof ChunkView] !== selected[k as keyof ChunkView])) return invalid();
  if (selected && (!sameSource(chunk.source, selected.source) || JSON.stringify(chunk.pages) !== JSON.stringify(selected.pages) || JSON.stringify(chunk.paragraphs) !== JSON.stringify(selected.paragraphs))) return invalid();
  return { ...chunk, content, contentDigest, ...file };
}
export function validatePage<T>(value: unknown, page: number, pageSize: number, parse: (v: unknown) => T, key: (v: T) => string): Page<T> {
  const v = object(value); integer(page, 1, 10000); integer(pageSize, 1, 100);
  if (v.page !== page || v.pageSize !== pageSize || !Array.isArray(v.items)) return invalid();
  const total = integer(v.total, 0, Number.MAX_SAFE_INTEGER), items = v.items.map(parse);
  if (items.length !== Math.min(pageSize, Math.max(0, total - (page - 1) * pageSize)) || new Set(items.map(key)).size !== items.length) return invalid();
  return { items, total, page, pageSize };
}
export function validQuery(value: string): boolean { return !!value.trim() && value.length <= 500 && value.isWellFormed() && !value.includes("\0"); }
export function failure(error: unknown) {
  const e = error && typeof error === "object" ? error as { name?: string; status?: number; code?: string; correlationId?: string } : {};
  const denied = e.status === 401 || e.status === 403, cancelled = e.name === "AbortError", conflict = e.status === 409;
  const code = typeof e.code === "string" && /^[A-Z][A-Z0-9_]{0,127}$/.test(e.code) ? e.code : null;
  // Consume only bounded original SDK fields, including its root-owned CID header extension.
  const cid = typeof e.correlationId === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(e.correlationId) ? e.correlationId : null;
  const message = denied ? "当前会话或知识权限已失效，请重新进入。" : conflict ? "来源或索引版本已变化，请重新核对后构建；输入已保留。"
    : e.status === 404 ? "原来源已不可用，请刷新当前列表。" : code === "KNOWLEDGE_INDEX_CONTRACT_INVALID" ? "索引响应校验失败，请刷新重试。"
      : e.status === 400 ? "请检查来源版本和检索内容。" : "请求暂未确认，请重试；构建重试会复用同一请求标识。";
  return { denied, cancelled, conflict, code, cid, message: `${message}${code ? ` 代码：${code}` : ""}${cid ? ` · CID：${cid}` : ""}` };
}
/** Literal matches in the exact saved chunk, offsets are UTF-16; React renders text, never HTML. */
export function highlightRanges(content: string, terms: readonly string[]): readonly { start: number; end: number }[] {
  const found: { start: number; end: number }[] = [];
  for (const term of terms) { if (!term) continue; let from = 0, at = content.indexOf(term, from);
    while (at >= 0) { found.push({ start: at, end: at + term.length }); from = at + term.length; at = content.indexOf(term, from); } }
  found.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: { start: number; end: number }[] = [];
  for (const range of found) { const last = merged[merged.length - 1]; if (last && last.end >= range.start) last.end = Math.max(last.end, range.end); else merged.push({ ...range }); }
  return merged;
}
