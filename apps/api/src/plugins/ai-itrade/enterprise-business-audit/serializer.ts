import { ServiceUnavailableException } from "@nestjs/common";
import type { AuditOwnerPage, AuditOwnerRow, BusinessAuditKind, BusinessAuditPage, BusinessAuditRow, EnterpriseDirectory } from "./contracts";
import { AUDIT_ID, auditKind, type BusinessAuditQuery } from "./dto";
import { BUSINESS_AUDIT_ACTIONS, BUSINESS_AUDIT_RESOURCE_TYPES } from "./queries";

const unavailable = (): never => { throw new ServiceUnavailableException("Business audit unavailable"); };
const id = (v: unknown): string => typeof v === "string" && AUDIT_ID.test(v) ? v : unavailable();
const safe = (v: unknown, max: number): string => typeof v === "string" && v.length > 0 && v.length <= max
  && !Array.from(v).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) ? v : unavailable();
export function serializeAuditRow(row: AuditOwnerRow, kind: BusinessAuditKind, q: BusinessAuditQuery): BusinessAuditRow {
  const createdAt = new Date(row.createdAt).getTime();
  if (!Number.isFinite(createdAt) || createdAt < Date.parse(q.from) || createdAt >= Date.parse(q.to)
    || row.module !== "ai-itrade-business" || (row.status !== "success" && row.status !== "failed")
    || row.sourceKind !== kind || row.sourceEnterpriseId !== q.enterpriseId
    || !BUSINESS_AUDIT_ACTIONS[kind].includes(row.action) || !(BUSINESS_AUDIT_RESOURCE_TYPES[kind] as readonly string[]).includes(row.resourceType)
    || (q.status !== undefined && q.status !== row.status)
    || (q.resourceId !== undefined && row.resourceId !== q.resourceId)
    || (q.correlationId !== undefined && row.correlationId !== q.correlationId)) return unavailable();
  return { id: id(row.id), createdAt: new Date(createdAt).toISOString(), module: "ai-itrade-business",
    action: safe(row.action, 160), status: row.status,
    // AuditLog.userId has mixed historical identity owners; no name/email/table-existence guesses.
    actor: { id: typeof row.actorId === "string" && AUDIT_ID.test(row.actorId) ? row.actorId : null, identityType: "unclassified" },
    resourceType: safe(row.resourceType, 80), resourceId: id(row.resourceId),
    correlationId: typeof row.correlationId === "string" && AUDIT_ID.test(row.correlationId) ? row.correlationId : null,
    source: { kind: auditKind(row.sourceKind), recordId: id(row.sourceRecordId), enterpriseId: id(row.sourceEnterpriseId), available: true } };
}
export function serializeAuditPage(result: AuditOwnerPage, kind: BusinessAuditKind, q: BusinessAuditQuery): BusinessAuditPage {
  if (!result || !Array.isArray(result.items) || result.items.length > q.pageSize
    || !Number.isSafeInteger(result.total) || result.total < 0 || result.total < result.items.length) return unavailable();
  return { items: result.items.map(row => serializeAuditRow(row, kind, q)), total: result.total,
    page: q.page, pageSize: q.pageSize, scope: { enterpriseId: q.enterpriseId, kind, from: q.from, to: q.to } };
}
export function serializeDirectory(result: EnterpriseDirectory): EnterpriseDirectory {
  if (!result || !Array.isArray(result.enterprises)) return unavailable();
  return { projectId: id(result.projectId), enterprises: result.enterprises.map(e => {
    if (typeof e.synthetic !== "boolean") return unavailable();
    return { id: id(e.id), name: safe(e.name, 240), synthetic: e.synthetic };
  }) };
}
