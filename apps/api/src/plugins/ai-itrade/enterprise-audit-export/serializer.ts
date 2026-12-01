import { ServiceUnavailableException } from "@nestjs/common";
import type { BusinessAuditKind, BusinessAuditRow } from "../enterprise-business-audit/contracts";
import { auditKind } from "../enterprise-business-audit/dto";
import { leadCsv } from "../leads/leads-csv";
import { AUDIT_EXPORT_CONTENT_TYPE, AUDIT_EXPORT_LIMIT, type EnterpriseAuditExport } from "./contracts";
import { auditExportQuery, type AuditExportQuery } from "./dto";

export const AUDIT_EXPORT_COLUMNS = Object.freeze(["id", "createdAt", "module", "action", "status", "actorId", "resourceId", "correlationId"]);
export const auditExportFilename = (kind: BusinessAuditKind, enterpriseId: string) => `business-audit-${kind}-${enterpriseId}.csv`;
/** Input rows have already crossed the ORIGINAL strict row serializer. Explicit cells only:
 * never stringify an owner row, summary, headers, free text, contact, prompt or stack.
 * Original business CSV helper remains the sole formula/newline/quote escaping owner.
 */
export function serializeAuditExport(rows: readonly BusinessAuditRow[], inputKind: BusinessAuditKind, input: AuditExportQuery): EnterpriseAuditExport {
  const kind = auditKind(inputKind), q = auditExportQuery(input);
  if (rows.length > AUDIT_EXPORT_LIMIT || new Set(rows.map(row => row.id)).size !== rows.length) {
    throw new ServiceUnavailableException("Business audit export unavailable");
  }
  const sorted = [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { filename: auditExportFilename(kind, q.enterpriseId), contentType: AUDIT_EXPORT_CONTENT_TYPE,
    csv: leadCsv([AUDIT_EXPORT_COLUMNS, ...sorted.map(row => [row.id, row.createdAt, row.module, row.action, row.status,
      row.actor.id ?? "", row.resourceId, row.correlationId ?? ""])]), total: rows.length,
    scope: { enterpriseId: q.enterpriseId, kind, from: q.from, to: q.to } };
}
