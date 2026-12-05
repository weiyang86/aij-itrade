import type { AuditMetadata, CampaignDetail, CampaignSummary, EnterpriseDirectory, LeadDetail, LeadSummary, LedgerKind, Page } from "./types";

export const invalid = () => Object.assign(new Error("Campaign/lead response contract mismatch"), { status: 503 });
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(k => !Object.hasOwn(row, k))) throw invalid();
  return row;
}
export function id(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw invalid(); return value;
}
function text(value: unknown, max: number): string { if (typeof value !== "string" || value.length > max) throw invalid(); return value; }
function bool(value: unknown): boolean { if (typeof value !== "boolean") throw invalid(); return value; }
function integer(value: unknown, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) throw invalid(); return value;
}
export const pageNumber = (value: unknown) => integer(value, 1, 1000000);
function date(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw invalid(); return value;
}
function nullable<T>(value: unknown, parse: (v: unknown) => T): T | null { return value === null ? null : parse(value); }
function oneOf<T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) throw invalid(); return value as T;
}
export function kind(value: unknown): LedgerKind { return oneOf(value, ["campaign", "lead"]); }
export function directory(value: unknown): EnterpriseDirectory {
  const r = object(value, ["projectId", "enterprises"]); id(r.projectId);
  if (!Array.isArray(r.enterprises)) throw invalid();
  const ids = new Set<string>();
  for (const v of r.enterprises) {
    const e = object(v, ["id", "name", "synthetic"]), key = id(e.id);
    if (ids.has(key)) throw invalid(); ids.add(key); text(e.name, 10000); bool(e.synthetic);
  }
  return value as EnterpriseDirectory;
}
export function campaign(value: unknown, enterpriseId?: string, recordId?: string): CampaignSummary {
  const r = object(value, ["id", "enterpriseId", "marketingTaskId", "taskCurrentRevision", "sourceTaskRevision", "generationId", "resultRevision", "revision", "status", "heading", "synthetic", "createdAt", "updatedAt", "review", "publication"]);
  for (const key of ["id", "enterpriseId", "marketingTaskId", "generationId"]) id(r[key]);
  if (enterpriseId !== undefined && r.enterpriseId !== enterpriseId || recordId !== undefined && r.id !== recordId) throw invalid();
  for (const key of ["taskCurrentRevision", "sourceTaskRevision", "resultRevision", "revision"]) integer(r[key]);
  oneOf(r.status, ["draft"]); text(r.heading, 160); bool(r.synthetic); date(r.createdAt); date(r.updatedAt);
  if (r.review !== null) {
    const v = object(r.review, ["id", "campaignRevision", "decision", "submittedAt", "decidedAt", "reviewerMemberId"]);
    id(v.id); integer(v.campaignRevision); oneOf(v.decision, ["pending", "approved", "returned"]);
    date(v.submittedAt); nullable(v.decidedAt, date); nullable(v.reviewerMemberId, id);
  }
  if (r.publication !== null) {
    const v = object(r.publication, ["id", "campaignRevision", "reviewId", "historicalState", "publishedAt", "withdrawnAt", "currentValidity", "reason"]);
    id(v.id); integer(v.campaignRevision); nullable(v.reviewId, id); oneOf(v.historicalState, ["published", "withdrawn"]);
    date(v.publishedAt); nullable(v.withdrawnAt, date); oneOf(v.currentValidity, ["valid", "invalid", "unknown"]); text(v.reason, 1000);
  }
  return value as CampaignSummary;
}
export function campaignDetail(value: unknown, enterpriseId: string, recordId: string): CampaignDetail {
  const r = object(value, ["campaign", "template", "sourceResult"]), c = campaign(r.campaign, enterpriseId, recordId);
  const t = object(r.template, ["heading", "body", "ctaText"]); text(t.heading, 160); text(t.body, 20000); text(t.ctaText, 80);
  const s = object(r.sourceResult, ["generationId", "resultRevision", "text"]); id(s.generationId); integer(s.resultRevision); text(s.text, 20000);
  if (s.generationId !== c.generationId || s.resultRevision !== c.resultRevision) throw invalid(); return value as CampaignDetail;
}
export function lead(value: unknown, enterpriseId?: string, recordId?: string): LeadSummary {
  const r = object(value, ["id", "enterpriseId", "campaignId", "publicationId", "marketingTaskId", "synthetic", "status", "revision", "createdAt", "updatedAt", "maskedName", "maskedEmail", "maskedPhone", "followup"]);
  for (const key of ["id", "enterpriseId", "campaignId", "marketingTaskId"]) id(r[key]);
  nullable(r.publicationId, id);
  if (enterpriseId !== undefined && r.enterpriseId !== enterpriseId || recordId !== undefined && r.id !== recordId) throw invalid();
  bool(r.synthetic); oneOf(r.status, ["new", "contacted", "qualified", "closed"]); integer(r.revision); date(r.createdAt); date(r.updatedAt);
  nullable(r.maskedName, v => oneOf(v, ["***"])); nullable(r.maskedEmail, v => oneOf(v, ["***@***"])); nullable(r.maskedPhone, v => oneOf(v, ["***"]));
  const f = object(r.followup, ["state", "actorMemberId", "changedAt"]);
  if (f.state !== r.status) throw invalid(); nullable(f.actorMemberId, id); nullable(f.changedAt, date); return value as LeadSummary;
}
export function leadDetail(value: unknown, enterpriseId: string, recordId: string): LeadDetail {
  const r = object(value, ["lead"]); lead(r.lead, enterpriseId, recordId); return value as LeadDetail;
}
export function audit(value: unknown): AuditMetadata {
  const r = object(value, ["id", "correlationId", "action", "status", "actorId", "createdAt"]);
  id(r.id); nullable(r.correlationId, id); text(r.action, 160); text(r.status, 40); nullable(r.actorId, id); date(r.createdAt); return value as AuditMetadata;
}
export function page<T>(value: unknown, requestedPage: number, parse: (v: unknown) => T): Page<T> {
  pageNumber(requestedPage); const r = object(value, ["items", "total", "page", "pageSize"]);
  if (r.page !== requestedPage || r.pageSize !== 20 || !Array.isArray(r.items) || r.items.length > 20) throw invalid();
  const total = integer(r.total, 0), ids = new Set<unknown>();
  if (r.items.length > total || r.items.length > Math.max(0, total - (requestedPage - 1) * 20)) throw invalid();
  const items = r.items.map(v => { const item = parse(v); const key = (item as { id: string }).id; if (ids.has(key)) throw invalid(); ids.add(key); return item; });
  return { items, total, page: requestedPage, pageSize: 20 };
}
