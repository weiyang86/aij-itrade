import { AUDIT_KINDS } from "./types";
import type { AuditDraft, AuditKind, AuditPage, AuditQuery, AuditRow, AuditSource, EnterpriseDirectory } from "./types";

const DAY = 86_400_000;
export class AuditInputError extends Error { constructor() { super("请检查 ID、结果、页码及含时区的起止时间；时间范围须大于零且不超过 90 天。"); } }
const invalid = (): never => { throw new Error("Invalid business audit response"); };
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) return invalid();
  return value as Record<string, unknown>;
}
export function auditId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) return invalid();
  return value;
}
export function auditKind(value: unknown): AuditKind {
  if (!AUDIT_KINDS.includes(value as AuditKind)) return invalid();
  return value as AuditKind;
}
function text(value: unknown, max: number): string {
  if (typeof value !== "string" || !value || value.length > max || [...value].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return invalid();
  return value;
}
export function timestamp(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return invalid();
  const ms = Date.parse(value), day = Date.parse(value.slice(0, 10) + "T00:00:00.000Z");
  if (!Number.isFinite(ms) || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value.slice(0, 10)
    || value.slice(11, 13) > "23" || value.slice(14, 16) > "59" || value.slice(17, 19) > "59") return invalid();
  return new Date(ms).toISOString();
}
export function positive(value: unknown, max: number): number {
  const n = typeof value === "string" && /^[1-9][0-9]*$/.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1 || n > max) return invalid();
  return n;
}
export function defaultDraft(now = Date.now()): AuditDraft {
  return { resourceId: "", correlationId: "", status: "", from: new Date(now - 7 * DAY).toISOString(), to: new Date(now).toISOString() };
}
export function auditQuery(value: unknown): AuditQuery {
  try {
    const q = object(value, ["enterpriseId", "resourceId", "correlationId", "status", "from", "to", "page", "pageSize"]);
    const from = timestamp(q.from), to = timestamp(q.to);
    if (Date.parse(from) >= Date.parse(to) || Date.parse(to) - Date.parse(from) > 90 * DAY) return invalid();
    if (q.status !== undefined && q.status !== "success" && q.status !== "failed") return invalid();
    return { enterpriseId: auditId(q.enterpriseId), ...(q.resourceId === undefined ? {} : { resourceId: auditId(q.resourceId) }),
      ...(q.correlationId === undefined ? {} : { correlationId: auditId(q.correlationId) }),
      ...(q.status === undefined ? {} : { status: q.status as "success" | "failed" }), from, to,
      page: positive(q.page, 10000), pageSize: positive(q.pageSize, 50) };
  } catch { throw new AuditInputError(); }
}
export function queryFromDraft(enterpriseId: string, draft: AuditDraft, page = 1, pageSize = 20): AuditQuery {
  return auditQuery({ enterpriseId, from: draft.from.trim(), to: draft.to.trim(), page, pageSize,
    ...(draft.resourceId.trim() ? { resourceId: draft.resourceId.trim() } : {}),
    ...(draft.correlationId.trim() ? { correlationId: draft.correlationId.trim() } : {}), ...(draft.status ? { status: draft.status } : {}) });
}
export function directory(value: unknown): EnterpriseDirectory {
  const d = object(value, ["projectId", "enterprises"]);
  if (!Array.isArray(d.enterprises)) return invalid();
  const enterprises = d.enterprises.map(value => {
    const e = object(value, ["id", "name", "synthetic"]);
    if (typeof e.synthetic !== "boolean") return invalid();
    return { id: auditId(e.id), name: text(e.name, 240), synthetic: e.synthetic };
  });
  if (new Set(enterprises.map(e => e.id)).size !== enterprises.length) return invalid();
  return { projectId: auditId(d.projectId), enterprises };
}
export function source(value: unknown, kind?: AuditKind, enterpriseId?: string): AuditSource {
  const s = object(value, ["kind", "recordId", "enterpriseId", "available", "reason"]);
  if (typeof s.available !== "boolean") return invalid();
  const result: AuditSource = { kind: auditKind(s.kind), recordId: auditId(s.recordId), enterpriseId: auditId(s.enterpriseId), available: s.available,
    ...(s.reason === undefined ? {} : { reason: text(s.reason, 240) }) };
  if (kind && result.kind !== kind || enterpriseId && result.enterpriseId !== enterpriseId) return invalid();
  return result;
}
export function row(value: unknown, kind: AuditKind, q: AuditQuery, expectedId?: string): AuditRow {
  const r = object(value, ["id", "createdAt", "module", "action", "status", "actor", "resourceType", "resourceId", "correlationId", "source"]);
  const a = object(r.actor, ["id", "identityType"]), createdAt = timestamp(r.createdAt);
  const resourceTypes: Record<AuditKind, string[]> = { "marketing-task": ["marketing-task"], "trade-document": ["trade-document"],
    "marketing-campaign": ["marketing-task", "campaign-publication"], "marketing-task-lead": ["marketing-task", "marketing-task-lead"] };
  if (r.module !== "ai-itrade-business" || !/^(?:marketing-task|trade-document)\.[a-z][a-z-]{0,139}$/.test(String(r.action))
    || !resourceTypes[kind].includes(String(r.resourceType)) || !["success", "failed"].includes(String(r.status))
    || !["SysUser", "ClientMember", "unclassified"].includes(String(a.identityType))) return invalid();
  const result: AuditRow = { id: auditId(r.id), createdAt, module: "ai-itrade-business", action: r.action as string,
    status: r.status as AuditRow["status"], actor: { id: a.id === null ? null : auditId(a.id), identityType: a.identityType as AuditRow["actor"]["identityType"] },
    resourceType: r.resourceType as string, resourceId: auditId(r.resourceId), correlationId: r.correlationId === null ? null : auditId(r.correlationId),
    source: r.source === null ? null : source(r.source, kind, q.enterpriseId) };
  if (expectedId && result.id !== expectedId || Date.parse(createdAt) < Date.parse(q.from) || Date.parse(createdAt) >= Date.parse(q.to)
    || q.status && result.status !== q.status || q.resourceId && result.resourceId !== q.resourceId
    || q.correlationId && result.correlationId !== q.correlationId) return invalid();
  return result;
}
export function auditPage(value: unknown, kind: AuditKind, q: AuditQuery): AuditPage {
  const p = object(value, ["items", "total", "page", "pageSize", "scope"]), s = object(p.scope, ["enterpriseId", "kind", "from", "to"]);
  if (!Array.isArray(p.items) || p.items.length > q.pageSize || !Number.isSafeInteger(p.total) || Number(p.total) < p.items.length
    || p.items.length > 0 && Number(p.total) < (q.page - 1) * q.pageSize + p.items.length
    || p.page !== q.page || p.pageSize !== q.pageSize || s.enterpriseId !== q.enterpriseId || s.kind !== kind
    || timestamp(s.from) !== q.from || timestamp(s.to) !== q.to) return invalid();
  const items = p.items.map(v => row(v, kind, q));
  if (new Set(items.map(r => r.id)).size !== items.length) return invalid();
  return { items, total: p.total as number, page: q.page, pageSize: q.pageSize, scope: { enterpriseId: q.enterpriseId, kind, from: q.from, to: q.to } };
}
const ledgerRoutes: Record<AuditKind, string> = { "marketing-task": "marketing", "trade-document": "trade", "marketing-campaign": "campaigns", "marketing-task-lead": "leads" };
export function sourceLedgerHref(value: AuditSource): string {
  const s = source(value);
  if (!s.available) return invalid();
  return `/admin/plugins/ai-itrade/records/${ledgerRoutes[s.kind]}?` + new URLSearchParams({ enterpriseId: s.enterpriseId, recordId: s.recordId });
}
export function selectorQuery(kind: AuditKind, q: AuditQuery): string {
  return new URLSearchParams({ kind: auditKind(kind), ...Object.fromEntries(Object.entries(auditQuery(q)).map(([k, v]) => [k, String(v)])) }).toString();
}
