import { object, ownerId, sameSource, text, validateChunkSource, validateIndex, validatePage, validQuery } from "../knowledge-index/model";
import { validateQuestion, validateSummary } from "../enterprise-knowledge/model";
import { failure as originalFailure } from "../shared-knowledge-questions/model";
import type { ChunkSource, IndexedQuestion, IndexedQuestionCitation, IndexedQuestionSummary, IndexSummary } from "./types";

const invalid = (): never => { throw new Error("INDEXED_KNOWLEDGE_CONTRACT_INVALID"); };
const detail = (i: IndexSummary) => ({ ...i, capabilities: { query: true as const, rebuild: false } });
export const normalizeQuestion = (s: string) => s.trim().normalize("NFKC").trim();
export const validQuestion = (s: string) => validQuery(normalizeQuestion(s)) && new TextEncoder().encode(normalizeQuestion(s)).length <= 2000;
export function index(value: unknown, selectable = false): IndexSummary {
  const v = object(value), { capabilities: _capabilities, ...parsed } = validateIndex({ ...v, capabilities: { query: true, rebuild: false } });
  void _capabilities;
  if (parsed.state !== "ready" || (selectable && !parsed.active)) return invalid();
  return parsed;
}
export function sameIndex(a: IndexSummary, b: IndexSummary) {
  return a.id === b.id && a.indexVersion === b.indexVersion && a.contentDigest === b.contentDigest && a.title === b.title && sameSource(a.source, b.source);
}
function chunks(value: unknown, i: IndexSummary): readonly ChunkSource[] {
  if (!Array.isArray(value) || !value.length || value.length > 4) return invalid();
  const parsed = value.map(c => validateChunkSource(c, undefined, detail(i)));
  if (parsed.some(c => !c.content.trim() || c.ordinal > i.chunkCount) || new Set(parsed.map(c => c.id)).size !== parsed.length
    || parsed.reduce((n, c) => n + c.content.length, 0) > 6000) return invalid();
  return parsed;
}
export function summary(value: unknown): IndexedQuestionSummary {
  const v = object(value); if (v.mode !== "chunk-lexical/v1") return invalid();
  const query = text(v.query, 500), q = validateSummary({ ...object(v.question), query });
  return { mode: "chunk-lexical/v1", index: index(v.index), query, question: { id: q.id, status: q.status, createdAt: q.createdAt, updatedAt: q.updatedAt } };
}
export function question(value: unknown, expectedId?: string, selected?: IndexSummary): IndexedQuestion {
  const v = object(value), s = summary(value), inputChunks = chunks(v.inputChunks, s.index), raw = object(v.question), q = validateQuestion(raw, expectedId);
  if (selected && !sameIndex(s.index, selected)) return invalid();
  if (q.updatedAt < q.createdAt || (q.status === "answered" && (q.failureCode !== null || q.refusalCode !== null))
    || q.citations.length > 1 || (q.status === "refused" && q.refusalCode !== "INSUFFICIENT_EVIDENCE")) return invalid();
  for (const c of q.citations) {
    if (c.documentId !== s.index.source.documentId || c.title !== s.index.title || !Number.isFinite(c.evidenceCoverage)
      || c.excerpt !== c.locations.map(l => l.text).join(" ")) return invalid();
    for (const l of c.locations) {
      text(l.text, 800);
      if (!inputChunks.some(chunk => l.start >= chunk.start && l.end <= chunk.end
        && chunk.content.slice(l.start - chunk.start, l.end - chunk.start) === l.text)) return invalid();
    }
  }
  let runtime: IndexedQuestion["question"]["runtime"];
  if (raw.runtime !== undefined) {
    const r = object(raw.runtime);
    if (!["queued", "running", "succeeded", "failed"].includes(String(r.status))) return invalid();
    runtime = { runId: text(r.runId, 128), status: r.status as NonNullable<typeof runtime>["status"], promptVersion: text(r.promptVersion, 128),
      ...(r.traceId !== undefined ? { traceId: text(r.traceId, 128) } : {}), ...(r.errorCode !== undefined ? { errorCode: text(r.errorCode, 128) } : {}) };
  }
  return { ...s, inputChunks, question: { ...q, ...(runtime ? { runtime } : {}) } };
}
export function citation(value: unknown, selected: IndexedQuestion, chunkId: string): IndexedQuestionCitation {
  const v = object(value), i = index(v.index), original = selected.inputChunks.find(c => c.id === chunkId);
  if (!original || v.mode !== "chunk-lexical/v1" || ownerId(v.questionId) !== selected.question.id || !sameIndex(i, selected.index)) return invalid();
  const chunk = validateChunkSource(v.chunk, original, detail(i));
  if (chunk.content !== original.content || chunk.contentDigest !== original.contentDigest || chunk.fileId !== original.fileId
    || chunk.fileChecksum !== original.fileChecksum || chunk.parserVersion !== original.parserVersion) return invalid();
  return { mode: "chunk-lexical/v1", questionId: selected.question.id, index: i, chunk };
}
export const page = <T>(v: unknown, page: number, parse: (v: unknown) => T, key: (v: T) => string) => validatePage(v, page, 20, parse, key);
export function failure(error: unknown) {
  const f = originalFailure(error);
  return { ...f, message: f.status === 409 ? "来源、索引或请求内容已变化。问题已保留，请重新载入并选择当前索引后提交。"
    : f.status === 400 ? "当前索引未找到足够依据，或问题输入无效。请核对资料，并使用原文中相关的两个或更多关键词（最多500字）。" : f.status === 404 ? "来源或索引已撤回、删除、停用，或当前权限不可用。" : f.message };
}
