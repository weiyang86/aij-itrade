import { ServiceUnavailableException } from "@nestjs/common";
import { chunkId, wellFormed } from "../knowledge-index/chunker";
import { INDEX_ID, ORIGINAL_ID } from "../knowledge-index/knowledge-index.dto";
import { projectIndex as originalIndex, sameSource } from "../knowledge-index/projection";
import { INDEXED_QUESTION_MODE, type ChunkSource, type IndexedQuestion, type IndexedQuestionCitation, type IndexedQuestionSummary, type IndexSummary, type Page, type PageInput } from "./types";

const invalid = (): never => { throw new ServiceUnavailableException({ code: "INDEXED_KNOWLEDGE_OWNER_RESPONSE_INVALID" }); };
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && wellFormed(v) && !v.includes("\0");
const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const integer = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const digest = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function projectIndex(v: IndexSummary, selectable = false): IndexSummary {
  const { capabilities: _capabilities, ...index } = originalIndex(v, false);
  void _capabilities;
  if (index.state !== "ready" || (selectable && !index.active) || index.updatedAt < index.createdAt) return invalid();
  return index;
}
export function projectChunk(c: ChunkSource, i: IndexSummary): ChunkSource {
  if (!c || !c.source || !INDEX_ID.test(c.id) || c.indexId !== i.id || c.indexVersion !== i.indexVersion || !sameSource(c.source, i.source)
    || c.title !== i.title || c.contentDigest !== i.contentDigest || !integer(c.ordinal, 1, i.chunkCount)
    || !integer(c.start, 0, 49999) || !integer(c.end, c.start + 1, Math.min(50000, c.start + 800))
    || !text(c.content, 800) || !c.content.trim() || c.content.length !== c.end - c.start
    || c.id !== chunkId(i.source, i.contentDigest, c.start, c.end) || c.excerpt !== Array.from(c.content).slice(0, 400).join("")
    || (c.fileId !== null && (typeof c.fileId !== "string" || !ORIGINAL_ID.test(c.fileId)))
    || (c.fileChecksum !== null && !digest(c.fileChecksum)) || (c.fileId === null) !== (c.fileChecksum === null)
    || (c.parserVersion !== null && (!text(c.parserVersion, 128) || !c.parserVersion))
    || !Array.isArray(c.pages) || c.pages.length > 20 || (c.pages.length > 0 && !c.parserVersion)
    || !Array.isArray(c.paragraphs) || c.paragraphs.length > 800) return invalid();
  let page = 0, end = c.start, paragraph = 0;
  const pages = c.pages.map(p => {
    if (!p || !integer(p.page, page + 1, 20) || !integer(p.start, end, c.end - 1) || !integer(p.end, p.start + 1, c.end)) return invalid();
    page = p.page; end = p.end; return { page, start: p.start, end };
  });
  const paragraphs = c.paragraphs.map(p => { if (!integer(p, paragraph + 1, 50000)) return invalid(); paragraph = p; return p; });
  return { id: c.id, indexId: i.id, indexVersion: i.indexVersion, source: { ...i.source }, title: i.title, ordinal: c.ordinal,
    start: c.start, end: c.end, pages, paragraphs, excerpt: c.excerpt, content: c.content, contentDigest: c.contentDigest,
    fileId: c.fileId, fileChecksum: c.fileChecksum, parserVersion: c.parserVersion };
}
function summaryQuestion(q: IndexedQuestionSummary["question"], expectedId?: string) {
  if (!q || typeof q.id !== "string" || !ORIGINAL_ID.test(q.id) || (expectedId && q.id !== expectedId)
    || !["queued", "running", "answered", "refused", "failed"].includes(q.status) || !date(q.createdAt) || !date(q.updatedAt) || q.updatedAt < q.createdAt) return invalid();
  return { id: q.id, status: q.status, createdAt: q.createdAt, updatedAt: q.updatedAt };
}
export function projectSummary(v: IndexedQuestionSummary): IndexedQuestionSummary {
  if (!v || v.mode !== INDEXED_QUESTION_MODE || !text(v.query, 500) || !v.query.trim()) return invalid();
  return { mode: INDEXED_QUESTION_MODE, index: projectIndex(v.index), query: v.query, question: summaryQuestion(v.question) };
}
export function projectQuestion(v: IndexedQuestion, expectedId?: string): IndexedQuestion {
  const s = projectSummary(v), q = v.question, summary = summaryQuestion(q, expectedId);
  if (!Array.isArray(v.inputChunks) || !v.inputChunks.length || v.inputChunks.length > 4) return invalid();
  const inputChunks = v.inputChunks.map(c => projectChunk(c, s.index));
  if (new Set(inputChunks.map(c => c.id)).size !== inputChunks.length || inputChunks.reduce((n, c) => n + c.content.length, 0) > 6000
    || typeof q.idempotentReplay !== "boolean" || (q.answer !== null && !text(q.answer, 8000))
    || (q.failureCode !== null && (!text(q.failureCode, 128) || !/^[A-Z][A-Z0-9_]*$/.test(q.failureCode)))
    || (q.refusalCode !== null && q.refusalCode !== "INSUFFICIENT_EVIDENCE") || !Array.isArray(q.citations) || q.citations.length > 1) return invalid();
  const citations = q.citations.map(c => {
    if (!c || c.documentId !== s.index.source.documentId || c.title !== s.index.title || !text(c.documentCode, 80) || !c.documentCode
      || !date(c.updatedAt) || !text(c.excerpt, 800) || !c.excerpt.trim() || !Number.isFinite(c.evidenceCoverage) || c.evidenceCoverage < 0 || c.evidenceCoverage > 1
      || !Array.isArray(c.locations) || !c.locations.length || c.locations.length > 3) return invalid();
    let previousEnd = 0;
    const locations: { start: number; end: number; text: string }[] = c.locations.map((l: { start: number; end: number; text: string }) => {
      if (!l || !integer(l.start, 0, 49999) || !integer(l.end, l.start + 1, 50000) || !text(l.text, 800) || !l.text.trim()
        || l.start < previousEnd || l.text.length !== l.end - l.start || !inputChunks.some(chunk => l.start >= chunk.start && l.end <= chunk.end && chunk.content.slice(l.start - chunk.start, l.end - chunk.start) === l.text)) return invalid();
      previousEnd = l.end;
      return { start: l.start, end: l.end, text: l.text };
    });
    if (c.excerpt !== locations.map(l => l.text).join(" ")) return invalid();
    return { documentId: c.documentId, documentCode: c.documentCode, title: c.title, updatedAt: c.updatedAt, excerpt: c.excerpt, evidenceCoverage: c.evidenceCoverage, locations };
  });
  if (q.status === "answered" ? !q.answer?.trim() || !citations.length || q.failureCode !== null || q.refusalCode !== null
    : q.answer !== null || (q.status === "refused" && (citations.length > 0 || q.refusalCode !== "INSUFFICIENT_EVIDENCE"))) return invalid();
  let runtime: IndexedQuestion["question"]["runtime"];
  if (q.runtime !== undefined) {
    const r = q.runtime;
    if (!r || !text(r.runId, 128) || !r.runId || !["queued", "running", "succeeded", "failed"].includes(r.status)
      || !text(r.promptVersion, 128) || !r.promptVersion || (r.traceId !== undefined && (!text(r.traceId, 128) || !r.traceId))
      || (r.errorCode !== undefined && (!text(r.errorCode, 128) || !r.errorCode))) return invalid();
    runtime = { runId: r.runId, status: r.status, promptVersion: r.promptVersion, ...(r.traceId ? { traceId: r.traceId } : {}), ...(r.errorCode ? { errorCode: r.errorCode } : {}) };
  }
  return { ...s, inputChunks, question: { ...summary, answer: q.answer, citations, refusalCode: q.refusalCode,
    failureCode: q.failureCode, idempotentReplay: q.idempotentReplay, ...(runtime ? { runtime } : {}) } };
}
export function projectCitation(v: IndexedQuestionCitation, questionId: string, chunkId: string): IndexedQuestionCitation {
  if (!v || v.mode !== INDEXED_QUESTION_MODE || v.questionId !== questionId || v.chunk?.id !== chunkId) return invalid();
  const index = projectIndex(v.index);
  return { mode: INDEXED_QUESTION_MODE, questionId, index, chunk: projectChunk(v.chunk, index) };
}
export function projectPage<T, U>(v: Page<T>, p: PageInput, project: (v: T) => U, key: (v: U) => string): Page<U> {
  if (!v || v.page !== p.page || v.pageSize !== p.pageSize || !integer(v.total, 0, Number.MAX_SAFE_INTEGER) || !Array.isArray(v.items)
    || v.items.length !== Math.min(p.pageSize, Math.max(0, v.total - (p.page - 1) * p.pageSize))) return invalid();
  const items = v.items.map(project); if (new Set(items.map(key)).size !== items.length) return invalid();
  return { items, total: v.total, page: p.page, pageSize: p.pageSize };
}
