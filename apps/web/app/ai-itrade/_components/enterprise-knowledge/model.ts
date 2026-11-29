import type { KnowledgeDocument, KnowledgeEvidence, KnowledgePage, KnowledgeQuestion, KnowledgeQuestionSummary, KnowledgeSearch, KnowledgeSource, SourceLocation } from "./types";

const invalid = (): never => { throw new Error("Invalid enterprise knowledge response"); };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{20,32}$/.test(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const date = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const statuses = ["queued", "running", "answered", "refused", "failed"];
export const questionStatus = { queued: "等待处理", running: "正在生成", answered: "已完成", refused: "缺少依据", failed: "处理失败" } as const;
export const formatTime = (v: string) => new Date(v).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
export function validateDocument(v: unknown, expectedId?: string): KnowledgeDocument {
  if (!object(v) || !id(v.id) || (expectedId && v.id !== expectedId) || !text(v.workspaceId, 128) || !v.workspaceId
    || !text(v.documentCode, 80) || !v.documentCode || !text(v.title, 160) || !v.title.trim() || !text(v.content, 50000)
    || new TextEncoder().encode(v.content).length > 65536 || !["active", "inactive"].includes(String(v.status)) || !date(v.createdAt) || !date(v.updatedAt)) return invalid();
  return v as unknown as KnowledgeDocument;
}
export function validatePage<T>(v: unknown, page: number, row: (v: unknown) => T): KnowledgePage<T> {
  if (!object(v) || !Number.isSafeInteger(v.total) || Number(v.total) < 0 || v.page !== page || v.pageSize !== 20
    || !Array.isArray(v.items) || v.items.length > 20 || v.items.length > Number(v.total)) return invalid();
  const items = v.items.map(row);
  const ids = items.map(item => (item as { id: string }).id);
  if (new Set(ids).size !== ids.length) return invalid();
  return { items, total: Number(v.total), page, pageSize: 20 };
}
function locations(v: unknown, content?: string): readonly SourceLocation[] {
  if (!Array.isArray(v) || !v.length || v.length > 3) return invalid();
  let end = 0;
  for (const l of v) {
    if (!object(l) || !Number.isSafeInteger(l.start) || !Number.isSafeInteger(l.end) || Number(l.start) < end
      || Number(l.end) <= Number(l.start) || Number(l.end) > 50000 || !text(l.text, 50000) || !l.text.trim()
      || l.text.length !== Number(l.end) - Number(l.start)
      || (content !== undefined && content.slice(Number(l.start), Number(l.end)) !== l.text)) return invalid();
    end = Number(l.end);
  }
  return v as SourceLocation[];
}
function evidence(v: unknown): KnowledgeEvidence {
  if (!object(v) || !id(v.documentId) || !text(v.documentCode, 80) || !text(v.title, 160) || !text(v.excerpt, 800)
    || !v.excerpt.trim() || !date(v.updatedAt) || typeof v.evidenceCoverage !== "number" || v.evidenceCoverage < 0 || v.evidenceCoverage > 1) return invalid();
  locations(v.locations); return v as unknown as KnowledgeEvidence;
}
export function validateSearch(v: unknown): KnowledgeSearch {
  if (!object(v) || !["EVIDENCE_FOUND", "REFUSED"].includes(String(v.result)) || !Array.isArray(v.citations) || v.citations.length > 5
    || typeof v.evidenceCoverage !== "number" || v.evidenceCoverage < 0 || v.evidenceCoverage > 1) return invalid();
  v.citations.forEach(evidence);
  if (new Set(v.citations.map(c => c.documentId)).size !== v.citations.length
    || (v.result === "REFUSED" ? v.citations.length !== 0 || v.refusalCode !== "INSUFFICIENT_EVIDENCE" : !v.citations.length || v.refusalCode !== null)) return invalid();
  return v as unknown as KnowledgeSearch;
}
export function validateQuestion(v: unknown, expectedId?: string): KnowledgeQuestion {
  if (!object(v) || !id(v.id) || (expectedId && v.id !== expectedId) || !statuses.includes(String(v.status)) || !date(v.createdAt)
    || !date(v.updatedAt) || typeof v.idempotentReplay !== "boolean" || !Array.isArray(v.citations) || v.citations.length > 5
    || (v.answer !== null && !text(v.answer, 8000)) || (v.failureCode !== null && !text(v.failureCode, 128))
    || (v.refusalCode !== null && v.refusalCode !== "INSUFFICIENT_EVIDENCE")) return invalid();
  v.citations.forEach(evidence);
  // The original owner exposes validated source evidence while its Run is pending
  // or failed; evidence is not a generated answer. Refusal alone has no sources.
  if (v.status === "answered" ? !v.answer || !v.citations.length : v.answer !== null || (v.status === "refused" && v.citations.length !== 0)) return invalid();
  return v as unknown as KnowledgeQuestion;
}
export function validateSummary(v: unknown): KnowledgeQuestionSummary {
  if (!object(v) || !id(v.id) || !statuses.includes(String(v.status)) || !text(v.query, 500) || !v.query.trim() || !date(v.createdAt) || !date(v.updatedAt)) return invalid();
  return v as unknown as KnowledgeQuestionSummary;
}
export async function validateSource(v: unknown, expected: { documentId: string; updatedAt?: string; questionId?: string; title?: string; documentCode?: string; excerpt?: string }, signal: AbortSignal): Promise<KnowledgeSource> {
  if (!object(v) || v.documentId !== expected.documentId || v.sourceState !== "CURRENT" || !date(v.updatedAt)
    || (expected.updatedAt && v.updatedAt !== expected.updatedAt) || (expected.questionId && v.questionId !== expected.questionId)
    || (expected.title && v.title !== expected.title) || (expected.documentCode && v.documentCode !== expected.documentCode) || (expected.excerpt && v.excerpt !== expected.excerpt)
    || !text(v.documentCode, 80) || !text(v.title, 160) || !text(v.content, 50000) || !v.content.trim()
    || !text(v.excerpt, 800) || !v.excerpt.trim() || !text(v.checksum, 64) || !/^[a-f0-9]{64}$/.test(v.checksum)) return invalid();
  const bytes = new TextEncoder().encode(v.content);
  if (bytes.length > 65536) return invalid();
  locations(v.locations, v.content); signal.throwIfAborted();
  const digest = await crypto.subtle.digest("SHA-256", bytes); signal.throwIfAborted();
  if (Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") !== v.checksum) return invalid();
  return v as unknown as KnowledgeSource;
}
export function knowledgeFailure(error: unknown) {
  const status = object(error) ? Number(error.status) : 503;
  const cancelled = object(error) && (error.name === "AbortError" || error.code === "UI_RESPONSE_STALE");
  const messages: Record<number, string> = {
    400: "请检查编号、标题、正文或问题；文件仅支持 UTF-8 文本和 CSV。", 401: "登录会话已变化，请重新登录。",
    403: "企业或知识权限已变化，请重新确认访问。", 404: "资料或来源已不可用，可能已删除或停用。",
    409: "资料版本已变化，未提交内容已保留。请先重新读取原文，再人工合并并保存。",
    410: "问答已超过七天保留期。", 413: "文件超过 50KiB，请缩小后重试。", 429: "请求过于频繁，请稍后手动重试。",
  };
  return { status, cancelled, denied: status === 401 || status === 403, message: messages[status] ?? "资料服务暂时不可用，请稍后手动重试。" };
}
