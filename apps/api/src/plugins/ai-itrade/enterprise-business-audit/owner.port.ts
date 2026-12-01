import type { AdminRequest } from "../../../auth/auth.types";
import type { AdminBusinessScope } from "../admin-ledger/access.port";
import type { AuditOwnerPage, AuditOwnerRow, BusinessAuditKind, EnterpriseDirectory } from "./contracts";
import type { BusinessAuditQuery } from "./dto";

export const ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER = "ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER";
export type BusinessAuditTrustedScope = AdminBusinessScope;
/** Root binds original owners only. No default provider, own authz, audit writer or transaction.
 * run: original AdminBusinessAccess + chosen domain permission + explicit enterprise grant;
 * assert BOTH audit permissions using original PermissionsService before/after callback in scope.tx.
 * Directory must apply the same two checks inside the original directory transaction, including empty results.
 * list/detail delegate to new minimal original AuditQueryService in-tx methods using queries.ts.
 * Original access audit must commit successfully before any result leaves run/directory.
 */
export interface EnterpriseBusinessAuditOwner {
  directory(request: AdminRequest, kind: BusinessAuditKind): Promise<EnterpriseDirectory>;
  run<T>(request: AdminRequest, selection: { kind: BusinessAuditKind; enterpriseId: string; action: "list" | "detail" },
    operation: (scope: BusinessAuditTrustedScope) => Promise<T>): Promise<T>;
  listInTransaction(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, query: BusinessAuditQuery): Promise<AuditOwnerPage>;
  detailInTransaction(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, query: BusinessAuditQuery, id: string): Promise<AuditOwnerRow | null>;
}
