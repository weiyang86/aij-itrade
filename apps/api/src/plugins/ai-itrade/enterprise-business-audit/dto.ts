import { BadRequestException } from "@nestjs/common";
import { BUSINESS_AUDIT_KINDS, type AuditStatus, type BusinessAuditKind } from "./contracts";

export const AUDIT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const DAY = 86_400_000;
const invalid = (): never => { throw new BadRequestException("Invalid business audit query"); };
export function auditId(value: unknown): string {
  if (typeof value !== "string" || !AUDIT_ID.test(value)) return invalid();
  return value;
}
export function auditKind(value: unknown): BusinessAuditKind {
  if (typeof value !== "string" || !Object.hasOwn(BUSINESS_AUDIT_KINDS, value)) return invalid();
  return value as BusinessAuditKind;
}
function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || Object.keys(value).some(key => !allowed.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
export function auditDirectoryQuery(value: unknown) { object(value, []); }
function positive(value: unknown, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value === "string" && /^[1-9][0-9]*$/.test(value)) value = Number(value);
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > max) return invalid();
  return value;
}
function timestamp(value: unknown): number {
  // Require an explicit timezone, reject JS date normalization and ambiguous local timestamps.
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return invalid();
  const ms = Date.parse(value);
  const date = value.slice(0, 10), time = value.slice(11, 19);
  const dateMs = Date.parse(date + "T00:00:00.000Z");
  if (!Number.isFinite(ms) || !Number.isFinite(dateMs) || new Date(dateMs).toISOString().slice(0, 10) !== date
    || time.slice(0, 2) > "23" || time.slice(3, 5) > "59" || time.slice(6, 8) > "59") return invalid();
  return ms;
}
export type BusinessAuditQuery = Readonly<{
  enterpriseId: string; resourceId?: string; correlationId?: string; status?: AuditStatus;
  from: string; to: string; page: number; pageSize: number;
}>;
export function auditQuery(value: unknown, now = new Date()): BusinessAuditQuery {
  const q = object(value, ["enterpriseId", "resourceId", "correlationId", "status", "from", "to", "page", "pageSize"]);
  const to = q.to === undefined ? now.getTime() : timestamp(q.to);
  const from = q.from === undefined ? to - 7 * DAY : timestamp(q.from);
  if (!Number.isFinite(to) || !Number.isFinite(from) || from >= to || to - from > 90 * DAY) return invalid();
  if (q.status !== undefined && q.status !== "success" && q.status !== "failed") return invalid();
  return Object.freeze({ enterpriseId: auditId(q.enterpriseId),
    ...(q.resourceId === undefined ? {} : { resourceId: auditId(q.resourceId) }),
    ...(q.correlationId === undefined ? {} : { correlationId: auditId(q.correlationId) }),
    ...(q.status === undefined ? {} : { status: q.status as AuditStatus }),
    from: new Date(from).toISOString(), to: new Date(to).toISOString(),
    page: positive(q.page, 1, 10000), pageSize: positive(q.pageSize, 20, 50) });
}
