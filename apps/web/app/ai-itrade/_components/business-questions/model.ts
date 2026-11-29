import { safeRecordTarget, validateRange } from "../business-overview/model";
import { questions, type QuestionDetail, type QuestionId, type QuestionPage, type QuestionSummary } from "./types";

export const PAGE_SIZE = 20;
export const statusLabels = { queued: "排队中", running: "处理中", succeeded: "已完成", failed: "失败", empty: "范围内暂无记录" } as const;
const invalid = (): never => { throw new Error("Invalid business question response"); };
const integer = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const text = (value: unknown, max: number) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const utc = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const nullableText = (value: unknown) => value === null || text(value, 256);
export const isQuestionId = (id: unknown): id is QuestionId => typeof id === "string" && Object.hasOwn(questions, id);
export const validRequestKey = (key: unknown): key is string => typeof key === "string" && /^[\x21-\x7e]{16,128}$/.test(key);
const narrative = (value: unknown, max: number) => text(value, max) && !/[0-9０-９]/.test(String(value));
const keys = (value: object, allowed: string[]) => Object.keys(value).length === allowed.length && Object.keys(value).every(key => allowed.includes(key));

export function validateSummary(value: QuestionSummary, enterpriseId: string, id?: string, questionId?: QuestionId) {
  if (!value || value.enterpriseId !== enterpriseId || !text(value.id, 128) || (id !== undefined && value.id !== id)
    || !isQuestionId(value.questionId) || (questionId !== undefined && value.questionId !== questionId)
    || value.days !== questions[value.questionId].days || !text(value.title, 200)
    || !Object.hasOwn(statusLabels, value.status) || !nullableText(value.runId) || !nullableText(value.traceId) || !nullableText(value.errorCode)
    || !utc(value.createdAt) || !utc(value.updatedAt) || Date.parse(value.updatedAt) < Date.parse(value.createdAt)) invalid();
  return value;
}
export function validateQuestion(value: QuestionDetail, enterpriseId: string, synthetic?: boolean, id?: string, questionId?: QuestionId) {
  if (!value || typeof value !== "object") invalid();
  const q = validateSummary(value.question, enterpriseId, id, questionId), s = value.snapshot;
  validateRange(s, enterpriseId, q.days, synthetic);
  const ids: readonly string[] = questions[q.questionId].metricIds;
  if (!Array.isArray(s.metrics) || s.metrics.length !== ids.length || new Set(s.metrics.map(m => m?.id)).size !== ids.length) invalid();
  for (const m of s.metrics) {
    if (!m || !ids.includes(m.id) || m.status !== "ready" || !integer(m.value) || !text(m.label, 160)
      || !text(m.definition, 1000) || !text(m.timeField, 256) || !text(m.dedupKey, 256)) invalid();
  }
  if (!Array.isArray(s.sourceRecordIds) || s.sourceRecordIds.length > 500 || new Set(s.sourceRecordIds).size !== s.sourceRecordIds.length
    || s.sourceRecordIds.some(recordId => !text(recordId, 128)) || !Array.isArray(s.sources) || s.sources.length > 10) invalid();
  const sourceKeys = new Set<string>();
  for (const row of s.sources) {
    const kind = row?.metricId?.startsWith("marketing-") ? "marketing" : row?.metricId === "campaign-drafts" ? "campaign" : "trade";
    if (!row || !ids.includes(row.metricId) || row.kind !== kind || !safeRecordTarget(row) || !text(row.title, 160)
      || !s.sourceRecordIds.includes(row.recordId) || !utc(row.createdAt)
      || Date.parse(row.createdAt) < Date.parse(s.from) || Date.parse(row.createdAt) >= Date.parse(s.to)) invalid();
    const key = `${row.metricId}:${row.id}`; if (sourceKeys.has(key)) invalid(); sourceKeys.add(key);
  }
  const empty = s.metrics.every(m => m.value === 0);
  if (!empty && s.sourceRecordIds.length === 0) invalid();
  if (q.status === "empty" && (!empty || q.runId !== null || value.answer !== null)) invalid();
  if (q.status !== "succeeded") { if (value.answer !== null) invalid(); return value; }
  const a = value.answer;
  if (!a) return invalid();
  if (empty || !q.runId || !keys(a, ["summary", "observations", "nextChecks"]) || !narrative(a.summary, 600)
    || !Array.isArray(a.observations) || a.observations.length !== ids.length || a.observations.length < 1 || a.observations.length > 6
    || new Set(a.observations.map(o => o?.metricId)).size !== ids.length || !Array.isArray(a.nextChecks) || a.nextChecks.length > 3) invalid();
  for (const o of a.observations) {
    if (!o || !keys(o, ["metricId", "value", "text"]) || !ids.includes(o.metricId)
      || !integer(o.value) || o.value !== s.metrics.find(m => m.id === o.metricId)?.value || !narrative(o.text, 300)) invalid();
  }
  for (const check of a.nextChecks) {
    if (!check || !keys(check, ["metricId", "text"]) || !ids.includes(check.metricId) || !narrative(check.text, 300)) invalid();
  }
  return value;
}
export function validateExport(value: import("./types").QuestionExport, enterpriseId: string, synthetic: boolean | undefined, id: string, questionId: QuestionId) {
  if (!value || value.format !== "ai-itrade-business-question/v1" || !utc(value.exportedAt)) invalid();
  return validateQuestion(value, enterpriseId, synthetic, id, questionId);
}
export function validatePage(value: QuestionPage, enterpriseId: string, page: number) {
  if (!value || value.page !== page || value.pageSize !== PAGE_SIZE || !integer(value.total) || !Array.isArray(value.items)
    || value.items.length > PAGE_SIZE || value.items.length > Math.max(0, value.total - (page - 1) * PAGE_SIZE)
    || new Set(value.items.map(item => item?.id)).size !== value.items.length) invalid();
  value.items.forEach(item => validateSummary(item, enterpriseId)); return value;
}
export function questionFailure(error: unknown) {
  const e = error && typeof error === "object" ? error : {};
  if (("name" in e && e.name === "AbortError") || ("code" in e && e.code === "UI_RESPONSE_STALE")) return { cancelled: true, denied: false, message: "" };
  const status = "status" in e ? Number(e.status) : 503;
  if (status === 401) return { cancelled: false, denied: true, message: "登录已失效，请重新登录。" };
  if (status === 403) return { cancelled: false, denied: true, message: "当前企业或来源授权已失效，请重新核验访问范围。" };
  if (status === 409) return { cancelled: false, denied: false, message: "请求键与问题绑定冲突。已保留选题及原请求键；请核对历史，另建须明确选择。" };
  if (status === 400) return { cancelled: false, denied: false, message: "请求或统计来源不满足要求。已保留选题及原请求键，请核对后重试。" };
  if (status === 404) return { cancelled: false, denied: false, message: "问数记录不存在或已不可访问，请刷新历史。" };
  return { cancelled: false, denied: false, message: "问数请求失败或结果结构无效。请同步原记录或重试原请求，不会自动另建请求。" };
}
