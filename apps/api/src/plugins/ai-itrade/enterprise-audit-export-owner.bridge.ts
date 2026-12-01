import type { AdminRequest } from "../../auth/auth.types";
import type { AuditQueryService } from "../../audit-log/audit-query.service";
import type { ITradeAdminBusinessAccess } from "./admin-access";
import { BUSINESS_AUDIT_KINDS, type BusinessAuditKind } from "./enterprise-business-audit/contracts";
import type { BusinessAuditQuery } from "./enterprise-business-audit/dto";
import type { BusinessAuditTrustedScope } from "./enterprise-business-audit/owner.port";
import type { AuditExportSelection, EnterpriseAuditExportOwner } from "./enterprise-audit-export";

/** Fixed original SysUser/grant/audit transaction; neither a second scope predicate nor audit writer. */
export class ITradeEnterpriseAuditExportOwner implements EnterpriseAuditExportOwner {
  constructor(private readonly access: ITradeAdminBusinessAccess, private readonly queries: () => AuditQueryService) {}
  directory(request: AdminRequest, kind: BusinessAuditKind) {
    return this.access.directoryBusinessAuditExport(request, BUSINESS_AUDIT_KINDS[kind].permission);
  }
  run<T>(request: AdminRequest, selection: AuditExportSelection, operation: (scope: BusinessAuditTrustedScope) => Promise<T>) {
    return this.access.runBusinessAuditExport(request, { enterpriseId: selection.enterpriseId,
      permission: BUSINESS_AUDIT_KINDS[selection.kind].permission, action: "audit-export" }, operation);
  }
  listInTransaction(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, query: BusinessAuditQuery) {
    return this.queries().listEnterpriseInTransaction(scope, kind, query);
  }
}
