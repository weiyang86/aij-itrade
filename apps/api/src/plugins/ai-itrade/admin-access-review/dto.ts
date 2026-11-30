import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";

export type PageQuery = { page: number; pageSize: 20 };
export type Page<T> = PageQuery & { items: T[]; total: number };
export type TargetItem = { sysUserId: string; displayName: string };
export type EnterpriseItem = { enterpriseId: string; name: string; workspaceId: string; synthetic: boolean };
export type CreateRequest = { enterpriseId: string; targetSysUserId: string; reason: string; idempotencyKey: string };
export type DecisionRequest = { expectedRevision: number; idempotencyKey: string; decision: "approve" | "return"; reason: string };
export type RequestState = "pending" | "approved" | "returned";
export type RequestItem = {
  id: string; enterpriseId: string; workspaceId: string; applicant: TargetItem; target: TargetItem;
  requestedMode: "read"; reason: string; state: RequestState; revision: number;
  createdAt: string; expiresAt: string; decision: null | {
    reviewer: TargetItem; decision: "approve" | "return"; reason: string; decidedAt: string;
  };
};
export const unavailable = () => new ServiceUnavailableException("Admin access review unavailable");
const invalid = () => new BadRequestException("Invalid admin access review input");
export function entityId(input: unknown): string {
  if (typeof input !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input)) throw invalid();
  return input;
}
function object(input: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)
    || Object.keys(input).some(key => !allowed.includes(key))) throw invalid();
  return input as Record<string, unknown>;
}
function reason(input: unknown): string {
  if (typeof input !== "string" || input !== input.trim() || input.length < 1 || input.length > 1000
    || [...input].some(char => { const code = char.charCodeAt(0); return (code < 32 && ![9, 10, 13].includes(code)) || code === 127; })) throw invalid();
  return input;
}
export function pageQuery(input: unknown): PageQuery {
  const q = object(input, ["page", "pageSize"]);
  const page = q.page === undefined ? 1 : typeof q.page === "string" && /^[1-9][0-9]*$/.test(q.page) ? Number(q.page) : q.page;
  if (!Number.isSafeInteger(page) || Number(page) < 1 || Number(page) > 1000000
    || (q.pageSize !== undefined && q.pageSize !== 20 && q.pageSize !== "20")) throw invalid();
  return { page: Number(page), pageSize: 20 };
}
export function scopedPageQuery(input: unknown): PageQuery & { enterpriseId: string } {
  const q = object(input, ["enterpriseId", "page", "pageSize"]);
  return { enterpriseId: entityId(q.enterpriseId), ...pageQuery({ page: q.page, pageSize: q.pageSize }) };
}
export function enterpriseQuery(input: unknown): { enterpriseId: string } {
  const q = object(input, ["enterpriseId"]); return { enterpriseId: entityId(q.enterpriseId) };
}
export function createRequest(input: unknown): CreateRequest {
  const q = object(input, ["enterpriseId", "targetSysUserId", "reason", "idempotencyKey"]);
  return { enterpriseId: entityId(q.enterpriseId), targetSysUserId: entityId(q.targetSysUserId), reason: reason(q.reason),
    idempotencyKey: entityId(q.idempotencyKey) };
}
export function decisionRequest(input: unknown): DecisionRequest {
  const q = object(input, ["expectedRevision", "idempotencyKey", "decision", "reason"]);
  if (!Number.isSafeInteger(q.expectedRevision) || Number(q.expectedRevision) < 1 || Number(q.expectedRevision) > 2147483646
    || (q.decision !== "approve" && q.decision !== "return")) throw invalid();
  return { expectedRevision: Number(q.expectedRevision), idempotencyKey: entityId(q.idempotencyKey), decision: q.decision, reason: reason(q.reason) };
}
export function iso(input: Date | string): string {
  const value = new Date(input); if (!Number.isFinite(value.getTime())) throw unavailable(); return value.toISOString();
}
export function targetItem(input: TargetItem): TargetItem {
  if (!input || typeof input.displayName !== "string" || !input.displayName.trim() || input.displayName.length > 256) throw unavailable();
  try { entityId(input.sysUserId); } catch { throw unavailable(); }
  return { sysUserId: input.sysUserId, displayName: input.displayName };
}
export function page<T, R>(items: T[], total: number, query: PageQuery, project: (row: T) => R): Page<R> {
  if (!Array.isArray(items) || !Number.isSafeInteger(total) || total < 0 || items.length > 20 || items.length > total) throw unavailable();
  return { items: items.map(project), total, page: query.page, pageSize: 20 };
}
