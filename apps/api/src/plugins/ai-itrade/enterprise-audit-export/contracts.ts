import type { BusinessAuditKind, BusinessAuditScope, EnterpriseDirectory } from "../enterprise-business-audit/contracts";

export const BUSINESS_AUDIT_EXPORT_PERMISSION = "plugin.ai-itrade.business-audit.export";
export const AUDIT_EXPORT_LIMIT = 500;
export const AUDIT_EXPORT_CONTENT_TYPE = "text/csv;charset=utf-8" as const;
export type AuditExportDirectory = EnterpriseDirectory & { kind: BusinessAuditKind };
export type EnterpriseAuditExport = {
  filename: string; contentType: typeof AUDIT_EXPORT_CONTENT_TYPE; csv: string; total: number;
  scope: BusinessAuditScope;
};
