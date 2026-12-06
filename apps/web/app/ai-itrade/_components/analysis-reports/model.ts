import { validateRange } from "../business-overview/model";
import { metricIdsV2, safeRecordTargetV2 } from "../business-overview-extension/model";
import { LEAD_STATUSES } from "../leads/types";
import { validRequestKey } from "../business-questions/model";
import type { OverviewDays } from "../business-overview/types";
import type { DecisionDetail, DecisionPage, DecisionSource, DecisionSummary, DecisionWord } from "./types";

export { validRequestKey };
export const PAGE_SIZE = 20;
export const WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const statusLabels = { queued: "排队中", running: "分析中", succeeded: "已完成", failed: "生成失败", empty: "暂无业务记录" } as const;
const invalid = (): never => { throw new Error("Invalid analysis decision response"); };
const integer = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const utc = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const nullable = (v: unknown) => v === null || text(v, 256);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const keys = (v: unknown, allowed: readonly string[]) => object(v) && Object.keys(v).length === allowed.length && Object.keys(v).every(k => allowed.includes(k));
const narrative = (v: unknown, max: number) => text(v, max) && !/[0-9０-９]/.test(v);
export const isDays = (days: unknown): days is OverviewDays => days === 7 || days === 30 || days === 90;
const safeSource = (row: DecisionSource) => row.kind === "lead"
  ? [row.id, row.recordId, row.campaignId].every(v => text(v, 128)) && (row.publicationId === null || text(row.publicationId, 128))
    && row.href === `/ai-itrade/campaigns?leadId=${encodeURIComponent(row.id)}&recordId=${encodeURIComponent(row.recordId)}`
  : safeRecordTargetV2(row);

export function validateDecisionSummary(q: DecisionSummary, enterpriseId: string, id?: string, days?: OverviewDays) {
  if (!keys(q, ["id", "enterpriseId", "questionId", "title", "days", "status", "runId", "traceId", "createdAt", "updatedAt", "errorCode"])
    || q.enterpriseId !== enterpriseId || !text(q.id, 128) || (id !== undefined && q.id !== id)
    || !isDays(q.days) || q.questionId !== `d${q.days}` || (days !== undefined && q.days !== days)
    || !text(q.title, 200) || !Object.hasOwn(statusLabels, q.status) || !nullable(q.runId) || !nullable(q.traceId) || !nullable(q.errorCode)
    || !utc(q.createdAt) || !utc(q.updatedAt) || Date.parse(q.updatedAt) < Date.parse(q.createdAt)) invalid();
  return q;
}

/** Decisions have their own eight-metric validator; the original five questions stay unchanged. */
export function validateDecision(value: DecisionDetail, enterpriseId: string, synthetic?: boolean, id?: string, days?: OverviewDays) {
  if (!keys(value, ["question", "snapshot", "answer"])) invalid();
  const q = validateDecisionSummary(value.question, enterpriseId, id, days), s = value.snapshot;
  if (!keys(s, ["enterpriseId", "asOf", "from", "to", "timeZone", "days", "recordVisibility", "synthetic", "metrics", "sources", "sourceRecordIds"])) invalid();
  validateRange(s, enterpriseId, q.days, synthetic);
  if (!Array.isArray(s.metrics) || s.metrics.length !== 8 || new Set(s.metrics.map(m => m?.id)).size !== 8) invalid();
  for (const m of s.metrics) {
    if (!m || !metricIdsV2.includes(m.id) || m.status !== "ready" || !integer(m.value) || !text(m.label, 160)
      || !text(m.definition, 1000) || !text(m.timeField, 256) || !text(m.dedupKey, 256)
      || Object.keys(m).some(k => !["id", "label", "value", "status", "reason", "definition", "timeField", "dedupKey"].includes(k))
      || (m.reason !== undefined && !text(m.reason, 1000))) invalid();
  }
  if (!Array.isArray(s.sourceRecordIds) || s.sourceRecordIds.length > 500 || new Set(s.sourceRecordIds).size !== s.sourceRecordIds.length
    || s.sourceRecordIds.some(recordId => !text(recordId, 128)) || !Array.isArray(s.sources) || s.sources.length > 10) invalid();
  const seen = new Set<string>();
  for (const row of s.sources) {
    const expectedKind = row?.metricId?.startsWith("marketing-") ? "marketing" : row?.metricId === "campaign-drafts" ? "campaign"
      : row?.metricId === "publication-records" ? "publication" : row?.metricId === "lead-records" ? "lead" : "trade";
    const allowed = ["id", "recordId", "kind", "title", "createdAt", "href", "metricId", ...(expectedKind === "publication" || expectedKind === "lead" ? ["campaignId", "publicationId", "status"] : [])];
    if (!keys(row, allowed) || !metricIdsV2.includes(row.metricId) || row.kind !== expectedKind || !safeSource(row)
      || !text(row.title, 160) || !s.sourceRecordIds.includes(row.recordId) || !utc(row.createdAt)
      || !s.metrics.some(m => m.id === row.metricId && m.value !== null && m.value > 0)
      || Date.parse(row.createdAt) < Date.parse(s.from) || Date.parse(row.createdAt) >= Date.parse(s.to)) invalid();
    if ((row.kind === "publication" && !["published", "withdrawn"].includes(row.status))
      || (row.kind === "lead" && !LEAD_STATUSES.includes(row.status as typeof LEAD_STATUSES[number]))) invalid();
    const key = `${row.metricId}:${row.id}`;
    if (seen.has(key)) invalid();
    seen.add(key);
  }
  const empty = s.metrics.every(m => m.value === 0);
  if (!empty && s.sourceRecordIds.length === 0) invalid();
  if (empty && (s.sourceRecordIds.length !== 0 || s.sources.length !== 0)) invalid();
  if (q.status === "empty" && (!empty || q.runId !== null || value.answer !== null)) invalid();
  if (q.status !== "succeeded") { if (value.answer !== null) invalid(); return value; }
  const a = value.answer;
  if (!a) return invalid();
  if (!keys(a, ["summary", "observations", "nextChecks"]) || empty || !q.runId || !narrative(a.summary, 600)
    || !Array.isArray(a.observations) || a.observations.length !== 8 || new Set(a.observations.map(o => o?.metricId)).size !== 8
    || !Array.isArray(a.nextChecks) || a.nextChecks.length > 3) invalid();
  for (const o of a.observations) {
    if (!keys(o, ["metricId", "value", "text"]) || !metricIdsV2.includes(o.metricId) || !integer(o.value)
      || o.value !== s.metrics.find(m => m.id === o.metricId)?.value || !narrative(o.text, 300)) invalid();
  }
  for (const c of a.nextChecks) {
    if (!keys(c, ["metricId", "text"]) || !metricIdsV2.includes(c.metricId) || !narrative(c.text, 300)) invalid();
  }
  return value;
}

export function validateDecisionPage(value: DecisionPage, enterpriseId: string, page: number) {
  if (!keys(value, ["items", "total", "page", "pageSize"]) || value.page !== page || value.pageSize !== PAGE_SIZE || !integer(value.total)
    || !Array.isArray(value.items) || value.items.length > PAGE_SIZE || value.items.length > Math.max(0, value.total - (page - 1) * PAGE_SIZE)
    || new Set(value.items.map(q => q?.id)).size !== value.items.length) invalid();
  value.items.forEach(q => validateDecisionSummary(q, enterpriseId));
  return value;
}

export function validateDecisionWord(file: DecisionWord, id: string) {
  if (!file || !(file.blob instanceof Blob) || file.blob.type !== WORD_MIME || file.blob.size === 0 || file.blob.size > 5 * 1024 * 1024
    || file.originalName !== `analysis-decision-${id}.docx`) invalid();
  return file;
}

/** Key-order independent equality for a validated, immutable saved snapshot. */
export function sameSnapshot(a: DecisionDetail["snapshot"], b: DecisionDetail["snapshot"]) {
  const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
    : object(v) ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v);
  return canonical(a) === canonical(b);
}

export function decisionFailure(error: unknown) {
  const e = object(error) ? error : {};
  if (e.name === "AbortError" || e.code === "UI_RESPONSE_STALE") return { denied: false, cancelled: true, message: "请求已取消；可恢复原请求或重新读取历史。" };
  const status = Number(e.status);
  if (status === 401 || status === 403) return { denied: true, cancelled: false, message: status === 401 ? "登录已失效，请重新登录。" : "企业、报告或来源授权已失效。已清空本页结果，请重新核验权限。" };
  const message = status === 409 ? "原请求绑定冲突。请核对历史或恢复原请求；另建报告需要明确操作。"
    : status === 404 ? "报告或分析服务暂不可访问，请刷新历史并核对服务接入。"
    : status === 400 ? "报告范围或来源不满足要求。请核对当前企业与周期后恢复原请求。"
    : "分析服务请求失败或响应校验未通过。请恢复原请求或同步原报告，不会自动重新生成。";
  return { denied: false, cancelled: false, message };
}
