import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import type { BusinessAuditKind } from "./contracts";
import { auditDirectoryQuery, auditId, auditKind, auditQuery } from "./dto";
import { ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER, type EnterpriseBusinessAuditOwner } from "./owner.port";
import { serializeAuditPage, serializeAuditRow, serializeDirectory } from "./serializer";

@Injectable()
export class EnterpriseBusinessAuditService {
  constructor(@Inject(ITRADE_ENTERPRISE_BUSINESS_AUDIT_OWNER) private readonly owner: EnterpriseBusinessAuditOwner) {}
  async directory(request: AdminRequest, inputKind: BusinessAuditKind, input: unknown) {
    const kind = auditKind(inputKind); auditDirectoryQuery(input);
    return serializeDirectory(await this.owner.directory(request, kind));
  }
  list(request: AdminRequest, inputKind: BusinessAuditKind, input: unknown) {
    const kind = auditKind(inputKind), q = auditQuery(input);
    return this.owner.run(request, { kind, enterpriseId: q.enterpriseId, action: "list" }, async scope => {
      if (scope.enterpriseId !== q.enterpriseId) throw new ServiceUnavailableException("Business audit unavailable");
      return serializeAuditPage(await this.owner.listInTransaction(scope, kind, q), kind, q);
    });
  }
  detail(request: AdminRequest, inputKind: BusinessAuditKind, inputId: string, input: unknown) {
    const kind = auditKind(inputKind), id = auditId(inputId), q = auditQuery(input);
    return this.owner.run(request, { kind, enterpriseId: q.enterpriseId, action: "detail" }, async scope => {
      if (scope.enterpriseId !== q.enterpriseId) throw new ServiceUnavailableException("Business audit unavailable");
      const row = await this.owner.detailInTransaction(scope, kind, q, id);
      if (!row) throw new NotFoundException("Audit record unavailable");
      if (row.id !== id) throw new ServiceUnavailableException("Business audit unavailable");
      return serializeAuditRow(row, kind, q);
    });
  }
}
