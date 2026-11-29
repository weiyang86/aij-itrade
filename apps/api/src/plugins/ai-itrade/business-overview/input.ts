import { BadRequestException } from "@nestjs/common";
import { METRIC_IDS, type MetricId, type OverviewDays, type OverviewWindow } from "./types";

const invalid = (): never => { throw new BadRequestException({ code: "BUSINESS_OVERVIEW_INPUT_INVALID" }); };
export function metricId(value: unknown): MetricId {
  return typeof value === "string" && METRIC_IDS.includes(value as MetricId) ? value as MetricId : invalid();
}
function integer(value: unknown, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[1-9]\d{0,6}$/.test(value) || Number(value) > max) return invalid();
  return Number(value);
}
/** A time selector freezes the interval only; every request still uses the current original gate. */
export function overviewQuery(value: unknown, now: Date, paginated = false) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const q = value as Record<string, unknown>;
  const keys = paginated ? ["enterpriseId", "days", "asOf", "page", "pageSize"] : ["enterpriseId", "days", "asOf"];
  if (Object.keys(q).some(key => !keys.includes(key)) || typeof q.enterpriseId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(q.enterpriseId)) return invalid();
  const days = integer(q.days, 30, 90);
  if (days !== 7 && days !== 30 && days !== 90) return invalid();
  const current = now.getTime();
  if (!Number.isFinite(current)) return invalid();
  let to = current;
  if (q.asOf !== undefined) {
    if (typeof q.asOf !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(q.asOf)) return invalid();
    to = Date.parse(q.asOf);
    if (!Number.isFinite(to) || new Date(to).toISOString() !== q.asOf || to > current || to < current - 86_400_000) return invalid();
  }
  const window: OverviewWindow = { asOf: new Date(to).toISOString(), from: new Date(to - days * 86_400_000).toISOString(),
    to: new Date(to).toISOString(), timeZone: "Asia/Shanghai", days: days as OverviewDays };
  return { enterpriseId: q.enterpriseId, ...window, page: integer(q.page, 1, 100_000), pageSize: integer(q.pageSize, 20, 100) };
}
