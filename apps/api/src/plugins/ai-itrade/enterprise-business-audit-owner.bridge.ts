import type { AdminRequest } from "../../auth/auth.types";
import type { AuditQueryService } from "../../audit-log/audit-query.service";
import type { ITradeAdminBusinessAccess } from "./admin-access";
import { BUSINESS_AUDIT_KINDS, type BusinessAuditKind } from "./enterprise-business-audit/contracts";
import type { BusinessAuditQuery } from "./enterprise-business-audit/dto";
import type { BusinessAuditTrustedScope, EnterpriseBusinessAuditOwner } from "./enterprise-business-audit/owner.port";

/** Original owners supply the only session, permissions, grants, audit and query transactions. */
export class ITradeEnterpriseBusinessAuditOwner implements EnterpriseBusinessAuditOwner {
  constructor(private readonly access: ITradeAdminBusinessAccess, private readonly queries: () => AuditQueryService) {}
  directory(request: AdminRequest, kind: BusinessAuditKind) {
    return this.access.directoryBusinessAudit(request, BUSINESS_AUDIT_KINDS[kind].permission);
  }
  run<T>(request: AdminRequest, selection: { kind: BusinessAuditKind; enterpriseId: string; action: "list" | "detail" },
    operation: (scope: BusinessAuditTrustedScope) => Promise<T>): Promise<T> {
    return this.access.runBusinessAudit(request, { enterpriseId: selection.enterpriseId,
      permission: BUSINESS_AUDIT_KINDS[selection.kind].permission, action: "list" }, operation);
  }
  listInTransaction(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, query: BusinessAuditQuery) {
    return this.queries().listEnterpriseInTransaction(scope, kind, query);
  }
  detailInTransaction(scope: BusinessAuditTrustedScope, kind: BusinessAuditKind, query: BusinessAuditQuery, id: string) {
    return this.queries().detailEnterpriseInTransaction(scope, kind, query, id);
  }
}
