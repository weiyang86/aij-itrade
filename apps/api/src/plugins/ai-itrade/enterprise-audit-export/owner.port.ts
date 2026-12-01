import type { AdminRequest } from "../../../auth/auth.types";
import type { AuditOwnerPage, BusinessAuditKind, EnterpriseDirectory } from "../enterprise-business-audit/contracts";
import type { BusinessAuditQuery } from "../enterprise-business-audit/dto";
import type { BusinessAuditTrustedScope } from "../enterprise-business-audit/owner.port";

export const ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER = "ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER";
export type AuditExportSelection = Readonly<{ kind: BusinessAuditKind; enterpriseId: string; action: "audit-export" }>;
/** Root binds the ORIGINAL owners; this slice has no auth, audit writer, transaction or raw SQL.
 * directory/run require original SysUser session + audit.query + business audit view + export
 * + the chosen kind's functional permission + explicit enterprise grant, all AND.
 * run uses original runBusinessAuditExport: pre/post authorization in the SAME transaction,
 * original export success audit commit and final current-session check before resolving.
 * listInTransaction delegates unchanged original AuditQueryService.listEnterpriseInTransaction.
 * Original platform workspaceId:null queries remain unchanged. No stream/response side effects.
 */
export interface EnterpriseAuditExportOwner {
  directory(request: AdminRequest, kind: BusinessAuditKind): Promise<EnterpriseDirectory>;
  run<T>(request: AdminRequest, selection: AuditExportSelection,
    operation: (scope: BusinessAuditTrustedScope) => Promise<T>): Promise<T>;
  listInTransaction(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, query: BusinessAuditQuery): Promise<AuditOwnerPage>;
}
