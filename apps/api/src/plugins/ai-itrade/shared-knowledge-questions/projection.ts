import { SHARED_KNOWLEDGE_ID } from "./shared-knowledge-questions.dto";
import { ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { KnowledgeEvidence } from "../enterprise-knowledge/types";
import { type SharingPage, type SharedKnowledgeExport, type SharedKnowledgeOriginal, type SharedKnowledgeQuestion, type SharedKnowledgeSource, type SharedKnowledgeSummary } from "./types";

const invalid = (): never => { throw new ServiceUnavailableException({ code: "SHARED_KNOWLEDGE_OWNER_RESPONSE_INVALID" }); };
const text = (s: unknown, max: number): s is string => typeof s === "string" && s.length <= max && !s.includes("\0");
const date = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
const id = (s: unknown) => typeof s === "string" && SHARED_KNOWLEDGE_ID.test(s);
const status = (s: unknown) => ["queued", "running", "answered", "refused", "failed"].includes(String(s));
export function projectSource(s: SharedKnowledgeSource, enterpriseId?: string): SharedKnowledgeSource {
  const m = s?.source;
  if (!s || !m || !id(s.id) || !id(s.requestId) || !id(s.documentId) || !text(s.enterpriseId, 128) || !s.enterpriseId
    || (enterpriseId !== undefined && s.enterpriseId !== enterpriseId) || !text(s.purpose, 1000) || !s.purpose.trim()
    || s.status !== "published" || s.current !== true || !Number.isSafeInteger(s.revision) || s.revision < 1
    || !Number.isSafeInteger(s.sourceRevision) || s.sourceRevision < 1 || !/^[a-f0-9]{64}$/.test(s.sourceDigest)
    || !text(s.publishedByMemberId, 128) || !s.publishedByMemberId || !date(s.publishedAt)
    || s.withdrawnAt !== null || s.withdrawnByMemberId !== null || s.withdrawalReason !== null
    || m.documentId !== s.documentId || m.sourceRevision !== s.sourceRevision || m.sourceDigest !== s.sourceDigest
    || !text(m.documentCode, 80) || !m.documentCode || !text(m.title, 160) || !m.title.trim()
    || !text(m.authorMemberId, 128) || !m.authorMemberId || !date(m.savedAt)) return invalid();
  return { id: s.id, requestId: s.requestId, documentId: s.documentId, enterpriseId: s.enterpriseId, purpose: s.purpose,
    sourceRevision: s.sourceRevision, sourceDigest: s.sourceDigest, status: "published", current: true, revision: s.revision,
    publishedByMemberId: s.publishedByMemberId, publishedAt: s.publishedAt, withdrawnAt: null, withdrawnByMemberId: null, withdrawalReason: null,
    source: { documentId: m.documentId, sourceRevision: m.sourceRevision, sourceDigest: m.sourceDigest, documentCode: m.documentCode,
      title: m.title, authorMemberId: m.authorMemberId, savedAt: m.savedAt } };
}
function locations(rows: KnowledgeEvidence["locations"], content?: string) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 3) return invalid();
  let end = 0;
  return rows.map(l => {
    if (!l || !Number.isSafeInteger(l.start) || !Number.isSafeInteger(l.end) || l.start < end || l.end <= l.start || l.end > 50000
      || !text(l.text, 50000) || !l.text.trim() || l.text.length !== l.end - l.start || (content !== undefined && content.slice(l.start, l.end) !== l.text)) return invalid();
    end = l.end; return { start: l.start, end: l.end, text: l.text };
  });
}
function citations(rows: readonly KnowledgeEvidence[], s: SharedKnowledgeSource) {
  if (!Array.isArray(rows) || rows.length > 1) return invalid();
  return rows.map(c => {
    if (!c || c.documentId !== s.documentId || c.documentCode !== s.source.documentCode || c.title !== s.source.title || c.updatedAt !== s.source.savedAt
      || !text(c.excerpt, 800) || !c.excerpt.trim() || !Number.isFinite(c.evidenceCoverage) || c.evidenceCoverage < 0 || c.evidenceCoverage > 1) return invalid();
    return { documentId: c.documentId, documentCode: c.documentCode, title: c.title, updatedAt: c.updatedAt, excerpt: c.excerpt,
      evidenceCoverage: c.evidenceCoverage, locations: locations(c.locations) };
  });
}
export function projectQuestion(v: SharedKnowledgeQuestion, expectedId?: string, enterpriseId?: string): SharedKnowledgeQuestion {
  const s = projectSource(v?.source, enterpriseId), q = v.question;
  if (!q || !id(q.id) || (expectedId && q.id !== expectedId) || !status(q.status) || !date(q.createdAt) || !date(q.updatedAt)
    || !text(v.query, 500) || !v.query.trim() || typeof q.idempotentReplay !== "boolean"
    || (q.answer !== null && !text(q.answer, 8000)) || (q.failureCode !== null && !text(q.failureCode, 128))
    || (q.refusalCode !== null && q.refusalCode !== "INSUFFICIENT_EVIDENCE")) return invalid();
  const evidence = citations(q.citations, s);
  if (q.status === "answered" ? !q.answer?.trim() || !evidence.length || q.refusalCode !== null || q.failureCode !== null
    : q.answer !== null || (q.status === "refused" && (evidence.length !== 0 || q.refusalCode !== "INSUFFICIENT_EVIDENCE"))) return invalid();
  let runtime: SharedKnowledgeQuestion["question"]["runtime"];
  if (q.runtime !== undefined) {
    const r = q.runtime;
    if (!r || !text(r.runId, 128) || !r.runId || !["queued", "running", "succeeded", "failed"].includes(r.status)
      || !text(r.promptVersion, 128) || !r.promptVersion || (r.traceId !== undefined && (!text(r.traceId, 128) || !r.traceId))
      || (r.errorCode !== undefined && !text(r.errorCode, 128))) return invalid();
    // No provider payload, token counts, billing, workspace or arbitrary owner properties.
    runtime = { runId: r.runId, status: r.status, promptVersion: r.promptVersion, ...(r.traceId ? { traceId: r.traceId } : {}), ...(r.errorCode ? { errorCode: r.errorCode } : {}) };
  }
  return { source: s, query: v.query, question: { id: q.id, status: q.status, answer: q.answer, citations: evidence,
    refusalCode: q.refusalCode, failureCode: q.failureCode, idempotentReplay: q.idempotentReplay, createdAt: q.createdAt, updatedAt: q.updatedAt,
    ...(runtime ? { runtime } : {}) } };
}
export function projectSummary(v: SharedKnowledgeSummary, enterpriseId?: string): SharedKnowledgeSummary {
  const source = projectSource(v?.source, enterpriseId), q = v.question;
  if (!q || !id(q.id) || !status(q.status) || !date(q.createdAt) || !date(q.updatedAt) || !text(v.query, 500) || !v.query.trim()) return invalid();
  return { source, query: v.query, question: { id: q.id, status: q.status, createdAt: q.createdAt, updatedAt: q.updatedAt } };
}
export function projectPage<T, U>(v: SharingPage<T>, input: { page: number; pageSize: number }, row: (v: T) => U, key: (v: U) => string): SharingPage<U> {
  if (!v || v.page !== input.page || v.pageSize !== input.pageSize || !Number.isSafeInteger(v.total) || v.total < 0
    || !Array.isArray(v.items) || v.items.length > input.pageSize || v.items.length > Math.max(0, v.total - (input.page - 1) * input.pageSize)) return invalid();
  const items = v.items.map(row);
  if (new Set(items.map(key)).size !== items.length) return invalid();
  return { items, page: v.page, pageSize: v.pageSize, total: v.total };
}
export function projectOriginal(v: SharedKnowledgeOriginal, qid: string, enterpriseId?: string): SharedKnowledgeOriginal {
  const source = projectSource(v?.source, enterpriseId), o = v.original;
  if (!o || o.documentId !== source.documentId || o.questionId !== qid || o.documentCode !== source.source.documentCode || o.title !== source.source.title
    || o.updatedAt !== source.source.savedAt || o.sourceState !== "PUBLISHED_VERSION" || !text(o.content, 50000) || !o.content.trim() || Buffer.byteLength(o.content) > 65536
    || !text(o.excerpt, 800) || !o.excerpt.trim() || !/^[a-f0-9]{64}$/.test(o.checksum)
    || o.checksum !== source.sourceDigest || createHash("sha256").update(o.content).digest("hex") !== o.checksum) return invalid();
  return { source, original: { documentId: o.documentId, questionId: o.questionId, documentCode: o.documentCode, title: o.title, updatedAt: o.updatedAt,
    content: o.content, excerpt: o.excerpt, checksum: o.checksum, sourceState: "PUBLISHED_VERSION", locations: locations(o.locations, o.content) } };
}
export function projectExport(v: SharedKnowledgeExport, enterpriseId: string, qid: string): SharedKnowledgeExport {
  const source = projectSource(v?.source, enterpriseId);
  if (v.format !== "ai-itrade-shared-knowledge-question/v1" || v.enterpriseId !== enterpriseId || v.questionId !== qid || !date(v.exportedAt) || !date(v.createdAt)
    || !text(v.question, 500) || !v.question.trim() || !status(v.status) || (v.answer !== null && !text(v.answer, 8000))) return invalid();
  const evidence = citations(v.citations, source);
  if (v.status === "answered" ? !v.answer?.trim() || !evidence.length : v.answer !== null || (v.status === "refused" && evidence.length)) return invalid();
  return { format: v.format, enterpriseId, exportedAt: v.exportedAt, source, questionId: qid, question: v.question, status: v.status,
    answer: v.answer, citations: evidence, createdAt: v.createdAt };
}
