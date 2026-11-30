import { validateQuestion, validateSource } from "../enterprise-knowledge/model";
import { categories, type KnowledgePage, type TradeNewsCategory, type TradeNewsExport, type TradeNewsOriginal, type TradeNewsQuestion, type TradeNewsSource, type TradeNewsSummary } from "./types";
const invalid = (): never => { throw new Error("Invalid trade news response"); };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const text = (v: unknown, n: number): v is string => typeof v === "string" && v.length <= n && !v.includes("\0");
const id = (v: unknown) => typeof v === "string" && /^[a-z0-9]{20,32}$/.test(v);
export function source(v: unknown, category?: TradeNewsCategory): TradeNewsSource {
  if (!object(v) || !id(v.sourceDocumentId) || !Number.isSafeInteger(v.sourceRevision) || Number(v.sourceRevision) < 1
    || !Object.hasOwn(categories, String(v.category)) || (category && v.category !== category) || !text(v.sampleDate, 10)
    || !/^\d{4}-\d\d-\d\d$/.test(v.sampleDate) || !date(`${v.sampleDate}T00:00:00.000Z`) || !date(v.updatedAt)
    || !text(v.title, 160) || !v.title.trim() || !text(v.documentCode, 80) || !v.documentCode || v.synthetic !== true) return invalid();
  return v as unknown as TradeNewsSource;
}
export const sameSource = (a: TradeNewsSource, b: TradeNewsSource) => a.sourceDocumentId === b.sourceDocumentId && a.sourceRevision === b.sourceRevision
  && a.updatedAt === b.updatedAt && a.documentCode === b.documentCode && a.category === b.category && a.sampleDate === b.sampleDate && a.title === b.title;
function binding(q: TradeNewsQuestion) {
  if (q.question.citations.length > 1 || q.question.citations.some(c => c.documentId !== q.source.sourceDocumentId || c.documentCode !== q.source.documentCode
    || c.title !== q.source.title || c.updatedAt !== q.source.updatedAt)) return invalid();
}
export function question(v: unknown, expectedId?: string, expectedSource?: TradeNewsSource): TradeNewsQuestion {
  if (!object(v) || !text(v.query, 500) || !v.query.trim()) return invalid();
  const s = source(v.source), q = validateQuestion(v.question, expectedId);
  if (expectedSource && !sameSource(s, expectedSource)) return invalid();
  if (object(v.question) && v.question.runtime !== undefined) {
    const r = v.question.runtime;
    if (!object(r) || !text(r.runId, 128) || !r.runId || !["queued", "running", "succeeded", "failed"].includes(String(r.status))
      || !text(r.promptVersion, 128) || !r.promptVersion || (r.traceId !== undefined && !text(r.traceId, 128))
      || (r.errorCode !== undefined && !text(r.errorCode, 128))) return invalid();
  }
  const value = { source: s, query: v.query, question: q } as TradeNewsQuestion; binding(value); return value;
}
export function summary(v: unknown): TradeNewsSummary {
  if (!object(v) || !object(v.question) || !id(v.question.id) || !["queued", "running", "answered", "refused", "failed"].includes(String(v.question.status))
    || !date(v.question.createdAt) || !date(v.question.updatedAt) || !text(v.query, 500) || !v.query.trim()) return invalid();
  source(v.source); return v as unknown as TradeNewsSummary;
}
export function page<T>(v: unknown, expectedPage: number, row: (v: unknown) => T, key: (v: T) => string): KnowledgePage<T> {
  if (!object(v) || v.page !== expectedPage || v.pageSize !== 20 || !Number.isSafeInteger(v.total) || Number(v.total) < 0
    || !Array.isArray(v.items) || v.items.length > 20 || v.items.length > Number(v.total)) return invalid();
  const items = v.items.map(row); if (new Set(items.map(key)).size !== items.length) return invalid();
  return { items, page: expectedPage, pageSize: 20, total: Number(v.total) };
}
export async function original(v: unknown, selected: TradeNewsQuestion, signal: AbortSignal): Promise<TradeNewsOriginal> {
  if (!object(v)) return invalid(); const s = source(v.source);
  if (!sameSource(s, selected.source)) return invalid();
  const o = await validateSource(v.original, { documentId: s.sourceDocumentId, updatedAt: s.updatedAt, documentCode: s.documentCode,
    title: s.title, questionId: selected.question.id }, signal);
  const citation = selected.question.citations[0];
  if (citation && (o.excerpt !== citation.excerpt || JSON.stringify(o.locations) !== JSON.stringify(citation.locations))) return invalid();
  return { source: s, original: o };
}
export function exportData(v: unknown, selected: TradeNewsQuestion, enterpriseId: string): TradeNewsExport {
  if (!object(v) || v.format !== "ai-itrade-trade-news/v1" || v.enterpriseId !== enterpriseId || v.questionId !== selected.question.id
    || v.question !== selected.query || !date(v.exportedAt) || v.createdAt !== selected.question.createdAt || v.status !== selected.question.status
    || v.answer !== selected.question.answer || JSON.stringify(v.citations) !== JSON.stringify(selected.question.citations) || !sameSource(source(v.source), selected.source)) return invalid();
  return v as unknown as TradeNewsExport; // Preserve original fence receipt identity for root sink.
}
export function failure(error: unknown) {
  const status = object(error) ? Number(error.status) : 503;
  const cancelled = object(error) && (error.name === "AbortError" || error.code === "UI_RESPONSE_STALE");
  const messages: Record<number, string> = { 400: "请检查来源、版本和问题（最多500字）。", 401: "登录会话已变化，请重新登录。",
    403: "当前成员、企业或知识权限已变化，请重新确认访问。", 404: "来源或记录已删除、停用或不可用。",
    409: "来源版本已变化或请求键已用于不同内容。问题已保留，请重新载入来源并选择版本后提交。",
    410: "问答已超过七天保留期，答案、来源和导出已不可用。", 429: "请求过于频繁，请稍后手动重试。" };
  return { status, cancelled, purge: [401, 403, 404, 409, 410].includes(status), denied: [401, 403].includes(status),
    message: messages[status] ?? "资讯服务暂时不可用。问题已保留，可使用同一请求重试。" };
}
