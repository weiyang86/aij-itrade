import { ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { KnowledgeEvidence } from "../enterprise-knowledge/types";
import { TRADE_NEWS_CATEGORIES, type KnowledgePage, type TradeNewsExport, type TradeNewsOriginal, type TradeNewsQuestion, type TradeNewsSource, type TradeNewsSummary } from "./types";

const invalid = (): never => { throw new ServiceUnavailableException({ code: "TRADE_NEWS_OWNER_RESPONSE_INVALID" }); };
const text = (s: unknown, max: number): s is string => typeof s === "string" && s.length <= max && !s.includes("\0");
const date = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
const id = (s: unknown) => typeof s === "string" && /^[a-z0-9]{20,32}$(?![\s\S])/.test(s);
const status = (s: unknown) => ["queued", "running", "answered", "refused", "failed"].includes(String(s));
export function projectSource(s: TradeNewsSource): TradeNewsSource {
  if (!s || !id(s.sourceDocumentId) || !Number.isSafeInteger(s.sourceRevision) || s.sourceRevision < 1 || !TRADE_NEWS_CATEGORIES.includes(s.category)
    || !/^\d{4}-\d\d-\d\d$/.test(s.sampleDate) || !date(`${s.sampleDate}T00:00:00.000Z`) || !date(s.updatedAt)
    || !text(s.title, 160) || !s.title.trim() || !text(s.documentCode, 80) || !s.documentCode || s.synthetic !== true) return invalid();
  return { sourceDocumentId: s.sourceDocumentId, sourceRevision: s.sourceRevision, category: s.category, sampleDate: s.sampleDate,
    documentCode: s.documentCode, title: s.title, updatedAt: s.updatedAt, synthetic: true };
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
function citations(rows: readonly KnowledgeEvidence[], s: TradeNewsSource) {
  if (!Array.isArray(rows) || rows.length > 1) return invalid();
  return rows.map(c => {
    if (!c || c.documentId !== s.sourceDocumentId || c.documentCode !== s.documentCode || c.title !== s.title || c.updatedAt !== s.updatedAt
      || !text(c.excerpt, 800) || !c.excerpt.trim() || !Number.isFinite(c.evidenceCoverage) || c.evidenceCoverage < 0 || c.evidenceCoverage > 1) return invalid();
    return { documentId: c.documentId, documentCode: c.documentCode, title: c.title, updatedAt: c.updatedAt, excerpt: c.excerpt,
      evidenceCoverage: c.evidenceCoverage, locations: locations(c.locations) };
  });
}
export function projectQuestion(v: TradeNewsQuestion, expectedId?: string): TradeNewsQuestion {
  const s = projectSource(v?.source), q = v.question;
  if (!q || !id(q.id) || (expectedId && q.id !== expectedId) || !status(q.status) || !date(q.createdAt) || !date(q.updatedAt)
    || !text(v.query, 500) || !v.query.trim() || typeof q.idempotentReplay !== "boolean"
    || (q.answer !== null && !text(q.answer, 8000)) || (q.failureCode !== null && !text(q.failureCode, 128))
    || (q.refusalCode !== null && q.refusalCode !== "INSUFFICIENT_EVIDENCE")) return invalid();
  const evidence = citations(q.citations, s);
  if (q.status === "answered" ? !q.answer?.trim() || !evidence.length || q.refusalCode !== null || q.failureCode !== null
    : q.answer !== null || (q.status === "refused" && (evidence.length !== 0 || q.refusalCode !== "INSUFFICIENT_EVIDENCE"))) return invalid();
  let runtime: TradeNewsQuestion["question"]["runtime"];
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
export function projectSummary(v: TradeNewsSummary): TradeNewsSummary {
  const source = projectSource(v?.source), q = v.question;
  if (!q || !id(q.id) || !status(q.status) || !date(q.createdAt) || !date(q.updatedAt) || !text(v.query, 500) || !v.query.trim()) return invalid();
  return { source, query: v.query, question: { id: q.id, status: q.status, createdAt: q.createdAt, updatedAt: q.updatedAt } };
}
export function projectPage<T, U>(v: KnowledgePage<T>, input: { page: number; pageSize: number }, row: (v: T) => U, key: (v: U) => string): KnowledgePage<U> {
  if (!v || v.page !== input.page || v.pageSize !== input.pageSize || !Number.isSafeInteger(v.total) || v.total < 0
    || !Array.isArray(v.items) || v.items.length > input.pageSize || v.items.length > v.total) return invalid();
  const items = v.items.map(row);
  if (new Set(items.map(key)).size !== items.length) return invalid();
  return { items, page: v.page, pageSize: v.pageSize, total: v.total };
}
export function projectOriginal(v: TradeNewsOriginal, qid: string): TradeNewsOriginal {
  const source = projectSource(v?.source), o = v.original;
  if (!o || o.documentId !== source.sourceDocumentId || o.questionId !== qid || o.documentCode !== source.documentCode || o.title !== source.title
    || o.updatedAt !== source.updatedAt || o.sourceState !== "CURRENT" || !text(o.content, 50000) || !o.content.trim() || Buffer.byteLength(o.content) > 65536
    || !text(o.excerpt, 800) || !o.excerpt.trim() || !/^[a-f0-9]{64}$/.test(o.checksum)
    || createHash("sha256").update(o.content).digest("hex") !== o.checksum) return invalid();
  return { source, original: { documentId: o.documentId, questionId: o.questionId, documentCode: o.documentCode, title: o.title, updatedAt: o.updatedAt,
    content: o.content, excerpt: o.excerpt, checksum: o.checksum, sourceState: "CURRENT", locations: locations(o.locations, o.content) } };
}
export function projectExport(v: TradeNewsExport, enterpriseId: string, qid: string): TradeNewsExport {
  const source = projectSource(v?.source);
  if (v.format !== "ai-itrade-trade-news/v1" || v.enterpriseId !== enterpriseId || v.questionId !== qid || !date(v.exportedAt) || !date(v.createdAt)
    || !text(v.question, 500) || !v.question.trim() || !status(v.status) || (v.answer !== null && !text(v.answer, 8000))) return invalid();
  const evidence = citations(v.citations, source);
  if (v.status === "answered" ? !v.answer?.trim() || !evidence.length : v.answer !== null || (v.status === "refused" && evidence.length)) return invalid();
  return { format: v.format, enterpriseId, exportedAt: v.exportedAt, source, questionId: qid, question: v.question, status: v.status,
    answer: v.answer, citations: evidence, createdAt: v.createdAt };
}
