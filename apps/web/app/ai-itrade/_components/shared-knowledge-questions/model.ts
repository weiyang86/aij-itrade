import type { KnowledgeEvidence } from "../enterprise-knowledge/types";
import type { SharingPage, SharedKnowledgeExport, SharedKnowledgeOriginal, SharedKnowledgeQuestion, SharedKnowledgeSource, SharedKnowledgeSummary } from "./types";
const invalid = (): never => { throw new Error("Invalid shared knowledge question response"); };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const text = (v: unknown, n: number): v is string => typeof v === "string" && v.length <= n && !v.includes("\0");
const id = (v: unknown) => typeof v === "string" && /^(?:[a-z0-9]{20,32}|[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})$(?![\s\S])/.test(v);
const status = (v: unknown) => ["queued", "running", "answered", "refused", "failed"].includes(String(v));
export const normalizeQuestion = (s: string) => s.trim().normalize("NFKC").trim();
export function source(v: unknown, enterpriseId?: string): SharedKnowledgeSource {
  if (!object(v) || !object(v.source)) return invalid(); const m = v.source;
  if (!id(v.id) || !id(v.requestId) || !id(v.documentId) || !text(v.enterpriseId, 128) || !v.enterpriseId
    || (enterpriseId !== undefined && v.enterpriseId !== enterpriseId) || v.status !== "published" || v.current !== true
    || !Number.isSafeInteger(v.revision) || Number(v.revision) < 1 || !Number.isSafeInteger(v.sourceRevision) || Number(v.sourceRevision) < 1
    || !text(v.sourceDigest, 64) || !/^[a-f0-9]{64}$/.test(v.sourceDigest) || !text(v.purpose, 1000) || !v.purpose.trim()
    || !text(v.publishedByMemberId, 128) || !v.publishedByMemberId || !date(v.publishedAt)
    || v.withdrawnByMemberId !== null || v.withdrawnAt !== null || v.withdrawalReason !== null
    || m.documentId !== v.documentId || m.sourceRevision !== v.sourceRevision || m.sourceDigest !== v.sourceDigest
    || !text(m.documentCode, 80) || !m.documentCode || !text(m.title, 160) || !m.title.trim()
    || !text(m.authorMemberId, 128) || !m.authorMemberId || !date(m.savedAt)) return invalid();
  return v as unknown as SharedKnowledgeSource;
}
export const sameSource = (a: SharedKnowledgeSource, b: SharedKnowledgeSource) => a.id === b.id && a.requestId === b.requestId && a.enterpriseId === b.enterpriseId
  && a.documentId === b.documentId && a.sourceRevision === b.sourceRevision && a.sourceDigest === b.sourceDigest && a.revision === b.revision
  && a.source.documentCode === b.source.documentCode && a.source.title === b.source.title && a.source.savedAt === b.source.savedAt;
function locations(rows: unknown, content?: string) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 3) return invalid(); let end = 0;
  for (const l of rows) {
    if (!object(l) || !Number.isSafeInteger(l.start) || !Number.isSafeInteger(l.end) || Number(l.start) < end || Number(l.end) <= Number(l.start)
      || Number(l.end) > 50000 || !text(l.text, 50000) || !l.text.trim() || l.text.length !== Number(l.end) - Number(l.start)
      || (content !== undefined && content.slice(Number(l.start), Number(l.end)) !== l.text)) return invalid(); end = Number(l.end);
  }
}
function citations(rows: unknown, s: SharedKnowledgeSource): readonly KnowledgeEvidence[] {
  if (!Array.isArray(rows) || rows.length > 1) return invalid();
  for (const c of rows) {
    if (!object(c) || c.documentId !== s.documentId || c.documentCode !== s.source.documentCode || c.title !== s.source.title || c.updatedAt !== s.source.savedAt
      || !text(c.excerpt, 800) || !c.excerpt.trim() || typeof c.evidenceCoverage !== "number" || !Number.isFinite(c.evidenceCoverage)
      || c.evidenceCoverage < 0 || c.evidenceCoverage > 1) return invalid(); locations(c.locations);
  }
  return rows as KnowledgeEvidence[];
}
export function question(v: unknown, expectedId?: string, expectedSource?: SharedKnowledgeSource, enterpriseId?: string): SharedKnowledgeQuestion {
  if (!object(v) || !object(v.question) || !text(v.query, 500) || !v.query.trim()) return invalid();
  const s = source(v.source, enterpriseId), q = v.question;
  if (expectedSource && !sameSource(s, expectedSource)) return invalid();
  if (!id(q.id) || (expectedId && q.id !== expectedId) || !status(q.status) || !date(q.createdAt) || !date(q.updatedAt)
    || typeof q.idempotentReplay !== "boolean" || (q.answer !== null && !text(q.answer, 8000)) || (q.failureCode !== null && !text(q.failureCode, 128))
    || (q.refusalCode !== null && q.refusalCode !== "INSUFFICIENT_EVIDENCE")) return invalid();
  const evidence = citations(q.citations, s);
  if (q.status === "answered" ? !q.answer || !String(q.answer).trim() || !evidence.length || q.refusalCode !== null || q.failureCode !== null
    : q.answer !== null || (q.status === "refused" && (evidence.length || q.refusalCode !== "INSUFFICIENT_EVIDENCE"))) return invalid();
  if (q.runtime !== undefined) {
    const r = q.runtime;
    if (!object(r) || !text(r.runId, 128) || !r.runId || !["queued", "running", "succeeded", "failed"].includes(String(r.status))
      || !text(r.promptVersion, 128) || !r.promptVersion || (r.traceId !== undefined && (!text(r.traceId, 128) || !r.traceId))
      || (r.errorCode !== undefined && !text(r.errorCode, 128))) return invalid();
  }
  return v as unknown as SharedKnowledgeQuestion;
}
export function summary(v: unknown, enterpriseId?: string): SharedKnowledgeSummary {
  if (!object(v) || !object(v.question) || !id(v.question.id) || !status(v.question.status) || !date(v.question.createdAt)
    || !date(v.question.updatedAt) || !text(v.query, 500) || !v.query.trim()) return invalid(); source(v.source, enterpriseId);
  return v as unknown as SharedKnowledgeSummary;
}
export function page<T>(v: unknown, expectedPage: number, row: (v: unknown) => T, key: (v: T) => string): SharingPage<T> {
  if (!object(v) || v.page !== expectedPage || v.pageSize !== 20 || !Number.isSafeInteger(v.total) || Number(v.total) < 0
    || !Array.isArray(v.items) || v.items.length > 20 || v.items.length > Math.max(0, Number(v.total) - (expectedPage - 1) * 20)) return invalid();
  const items = v.items.map(row); if (new Set(items.map(key)).size !== items.length) return invalid();
  return { items, page: expectedPage, pageSize: 20, total: Number(v.total) };
}
export async function original(v: unknown, selected: SharedKnowledgeQuestion, signal: AbortSignal): Promise<SharedKnowledgeOriginal> {
  if (!object(v) || !object(v.original)) return invalid(); const s = source(v.source, selected.source.enterpriseId), o = v.original;
  if (!sameSource(s, selected.source) || o.documentId !== s.documentId || o.questionId !== selected.question.id || o.sourceState !== "PUBLISHED_VERSION"
    || o.documentCode !== s.source.documentCode || o.title !== s.source.title || o.updatedAt !== s.source.savedAt || o.checksum !== s.sourceDigest
    || !text(o.content, 50000) || !o.content.trim() || !text(o.excerpt, 800) || !o.excerpt.trim()) return invalid();
  const bytes = new TextEncoder().encode(o.content); if (bytes.length > 65536) return invalid(); locations(o.locations, o.content);
  signal.throwIfAborted(); const digest = await crypto.subtle.digest("SHA-256", bytes); signal.throwIfAborted();
  if (Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("") !== o.checksum) return invalid();
  const citation = selected.question.citations[0];
  if (citation && (citation.excerpt !== o.excerpt || JSON.stringify(citation.locations) !== JSON.stringify(o.locations))) return invalid();
  return v as unknown as SharedKnowledgeOriginal;
}
export function exportData(v: unknown, selected: SharedKnowledgeQuestion, enterpriseId: string): SharedKnowledgeExport {
  if (!object(v) || v.format !== "ai-itrade-shared-knowledge-question/v1" || v.enterpriseId !== enterpriseId || v.questionId !== selected.question.id
    || v.question !== selected.query || !date(v.exportedAt) || v.createdAt !== selected.question.createdAt || v.status !== selected.question.status
    || v.answer !== selected.question.answer || JSON.stringify(v.citations) !== JSON.stringify(selected.question.citations)
    || !sameSource(source(v.source, enterpriseId), selected.source)) return invalid();
  return v as unknown as SharedKnowledgeExport; // Preserve original fence receipt identity.
}
export function failure(error: unknown) {
  const status = object(error) ? Number(error.status) : 503;
  const cancelled = object(error) && (error.name === "AbortError" || error.code === "UI_RESPONSE_STALE");
  const messages: Record<number, string> = { 400: "请检查发布来源和问题（最多500字）。", 401: "登录会话已变化，请重新登录。",
    403: "当前成员、企业或知识权限已变化，请重新确认访问。", 404: "发布来源或记录已撤回、删除、停用或不可用。",
    409: "发布版本已变化或请求键已用于不同内容。问题已保留，请重新载入来源并选择后提交。",
    410: "问答已超过七天保留期，答案、来源和导出已不可用。", 429: "请求过于频繁，请稍后手动重试。" };
  return { status, cancelled, purge: [401, 403, 404, 409, 410].includes(status), denied: [401, 403].includes(status),
    message: messages[status] ?? "问答服务暂时不可用，提交结果可能尚未确认。请先刷新本人历史，或使用同一请求重试。" };
}
