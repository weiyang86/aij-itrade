import { BadRequestException } from "@nestjs/common";
import { auditQuery, type BusinessAuditQuery } from "../enterprise-business-audit/dto";

export type AuditExportQuery = Omit<BusinessAuditQuery, "page" | "pageSize">;
/** Reuse the original 90-day, timezone-explicit query grammar; export never accepts pagination. */
export function auditExportQuery(value: unknown): AuditExportQuery {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || Object.keys(value).some(key => !["enterpriseId", "resourceId", "correlationId", "status", "from", "to"].includes(key))
    || !("from" in value) || !("to" in value) || value.from === undefined || value.to === undefined) {
    throw new BadRequestException("Export requires an explicit time range of at most 90 days and no pagination");
  }
  const query = auditQuery(value);
  return Object.freeze({ enterpriseId: query.enterpriseId, from: query.from, to: query.to,
    ...(query.resourceId === undefined ? {} : { resourceId: query.resourceId }),
    ...(query.correlationId === undefined ? {} : { correlationId: query.correlationId }),
    ...(query.status === undefined ? {} : { status: query.status }) });
}
