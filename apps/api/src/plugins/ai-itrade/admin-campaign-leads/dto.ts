import { BadRequestException } from "@nestjs/common";
import type { LeadState, LedgerKind } from "./contracts";

/** Strict server selection only; never accepts project, Workspace, actor, grants or contact flags. */
export type EnterpriseQuery = { enterpriseId: string };
export type PageQuery = EnterpriseQuery & { page: number; pageSize: number };
export type CampaignQuery = PageQuery & { status?: "draft" };
export type LeadQuery = PageQuery & { campaignId?: string; status?: LeadState };
const invalid = () => new BadRequestException("Invalid campaign and lead ledger query");
function object(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(k => !keys.includes(k))) throw invalid();
  return input as Record<string, unknown>;
}
export function recordId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw invalid(); return value;
}
function integer(value: unknown, fallback: number, max: number): number {
  const number = typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value;
  if (number === undefined) return fallback;
  if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 1 || number > max) throw invalid(); return number;
}
export function enterpriseQuery(input: unknown): EnterpriseQuery {
  const q = object(input, ["enterpriseId"]); return { enterpriseId: recordId(q.enterpriseId) };
}
function page(q: Record<string, unknown>): PageQuery {
  return { enterpriseId: recordId(q.enterpriseId), page: integer(q.page, 1, 1000000), pageSize: integer(q.pageSize, 20, 50) };
}
export function pageQuery(input: unknown): PageQuery { return page(object(input, ["enterpriseId", "page", "pageSize"])); }
export function campaignQuery(input: unknown): CampaignQuery {
  const q = object(input, ["enterpriseId", "page", "pageSize", "status"]);
  if (q.status !== undefined && q.status !== "draft") throw invalid();
  return { ...page(q), ...(q.status === undefined ? {} : { status: q.status }) };
}
export function leadQuery(input: unknown): LeadQuery {
  const q = object(input, ["enterpriseId", "page", "pageSize", "campaignId", "status"]);
  if (q.status !== undefined && !["new", "contacted", "qualified", "closed"].includes(q.status as string)) throw invalid();
  return { ...page(q), ...(q.campaignId === undefined ? {} : { campaignId: recordId(q.campaignId) }),
    ...(q.status === undefined ? {} : { status: q.status as LeadState }) };
}
export function directoryKind(input: unknown): LedgerKind {
  const q = object(input, ["kind"]); if (q.kind !== "campaign" && q.kind !== "lead") throw invalid(); return q.kind;
}
export function auditKind(value: unknown): LedgerKind {
  if (value === "campaigns") return "campaign"; if (value === "leads") return "lead"; throw invalid();
}
