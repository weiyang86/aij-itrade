import { metricLabels, type BusinessOverviewSnapshot, type MetricId, type OverviewDays, type OverviewDetails, type OverviewRange, type OverviewRecord } from "./types";

export const PAGE_SIZE = 20;
export const metricIds = Object.keys(metricLabels) as MetricId[];
const integer = (v: unknown, min = 0) => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
const text = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const utc = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const invalid = () => { throw new Error("Invalid business overview response"); };

export function validateRange(value: OverviewRange, enterpriseId: string, days: OverviewDays, synthetic?: boolean) {
  if (!value || value.enterpriseId !== enterpriseId || value.days !== days || value.timeZone !== "Asia/Shanghai"
    || !["enterprise", "own-or-assigned"].includes(value.recordVisibility) || typeof value.synthetic !== "boolean"
    || (synthetic !== undefined && synthetic !== value.synthetic) || !utc(value.asOf) || !utc(value.from) || !utc(value.to)
    || value.asOf !== value.to || Date.parse(value.to) - Date.parse(value.from) !== days * 86400000) invalid();
  return value;
}
export function validateOverview(value: BusinessOverviewSnapshot, enterpriseId: string, days: OverviewDays, synthetic?: boolean) {
  validateRange(value, enterpriseId, days, synthetic);
  if (!Array.isArray(value.metrics) || value.metrics.length !== metricIds.length
    || new Set(value.metrics.map(m => m?.id)).size !== metricIds.length) invalid();
  for (const m of value.metrics) {
    if (!m || !metricIds.includes(m.id) || !text(m.label) || !text(m.definition) || !text(m.timeField) || !text(m.dedupKey)
      || (m.reason !== undefined && !text(m.reason))
      || !(m.status === "ready" && integer(m.value) || m.status === "unavailable" && m.value === null)) invalid();
  }
  return { ...value, metrics: metricIds.map(id => value.metrics.find(m => m.id === id)!) };
}

const paths = { marketing: "/ai-itrade/marketing", trade: "/ai-itrade/trade-documents", campaign: "/ai-itrade/campaigns" } as const;
/** Only a known local module and the exact parent-record deep link can leave this view. */
export function safeRecordTarget(row: OverviewRecord) {
  if (!row || !text(row.id) || !text(row.recordId) || !Object.hasOwn(paths, row.kind) || typeof row.href !== "string") return false;
  const prefix = paths[row.kind];
  // Accept the module landing path while the root adds recordId deep-link support.
  if (row.href === prefix) return true;
  if (row.kind === "campaign" && row.href === `${prefix}?campaignId=${encodeURIComponent(row.id)}&recordId=${encodeURIComponent(row.recordId)}`) return true;
  const q = new URLSearchParams({ recordId: row.recordId }).toString();
  return row.href === `${prefix}?${q}` || row.href === `${prefix}?recordId=${encodeURIComponent(row.recordId)}`;
}
export function validateDetails(value: OverviewDetails, overview: BusinessOverviewSnapshot, metricId: MetricId, page: number) {
  validateRange(value, overview.enterpriseId, overview.days, overview.synthetic);
  if (value.asOf !== overview.asOf || value.from !== overview.from || value.to !== overview.to || value.recordVisibility !== overview.recordVisibility
    || value.metricId !== metricId || value.page !== page || value.pageSize !== PAGE_SIZE || !integer(value.total)
    || !Array.isArray(value.items) || value.items.length > PAGE_SIZE || value.items.length > value.total
    || new Set(value.items.map(row => row?.id)).size !== value.items.length) invalid();
  const expectedKind = metricId.startsWith("marketing-") ? "marketing" : metricId === "campaign-drafts" ? "campaign" : "trade";
  for (const row of value.items) {
    if (!row || row.kind !== expectedKind || !safeRecordTarget(row) || !text(row.title) || !utc(row.createdAt)
      || Date.parse(row.createdAt) < Date.parse(value.from) || Date.parse(row.createdAt) >= Date.parse(value.to)) invalid();
  }
  return value;
}
export function overviewFailure(error: unknown) {
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 503;
  if (status === 401) return { denied: true, message: "登录已失效，请重新登录后查看当前企业。" };
  if (status === 403) return { denied: true, message: "当前企业授权已失效，请重新核验企业权限。" };
  if (status === 400) return { denied: false, message: "统计范围已失效或参数无效，请刷新概览重新选择时间范围。" };
  if (status === 404) return { denied: false, message: "该指标明细暂不可用，请刷新概览。" };
  return { denied: false, message: "业务处理数据加载失败，请重试。" };
}
export function formatOverviewTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(value));
}
