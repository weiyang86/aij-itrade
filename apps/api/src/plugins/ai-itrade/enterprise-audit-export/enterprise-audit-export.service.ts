import { ConflictException, Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import type { BusinessAuditKind, BusinessAuditRow } from "../enterprise-business-audit/contracts";
import { auditDirectoryQuery, auditKind } from "../enterprise-business-audit/dto";
import { serializeAuditPage, serializeDirectory } from "../enterprise-business-audit/serializer";
import { AUDIT_EXPORT_LIMIT, type AuditExportDirectory } from "./contracts";
import { auditExportQuery } from "./dto";
import { ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER, type EnterpriseAuditExportOwner } from "./owner.port";
import { serializeAuditExport } from "./serializer";

@Injectable()
export class EnterpriseAuditExportService {
  constructor(@Inject(ITRADE_ENTERPRISE_AUDIT_EXPORT_OWNER) private readonly owner: EnterpriseAuditExportOwner) {}
  async directory(request: AdminRequest, inputKind: BusinessAuditKind, input: unknown): Promise<AuditExportDirectory> {
    const kind = auditKind(inputKind); auditDirectoryQuery(input);
    return { ...serializeDirectory(await this.owner.directory(request, kind)), kind };
  }
  async export(request: AdminRequest, inputKind: BusinessAuditKind, input: unknown) {
    const kind = auditKind(inputKind), query = auditExportQuery(input);
    // Deliberately no Response, header setter, stream or download sink in this slice.
    // Awaiting original run is the only exit: post-auth, audit commit and current session first.
    return await this.owner.run(request, { kind, enterpriseId: query.enterpriseId, action: "audit-export" }, async scope => {
      if (scope.enterpriseId !== query.enterpriseId) throw new ServiceUnavailableException("Business audit export unavailable");
      const rows: BusinessAuditRow[] = [];
      let total: number | undefined;
      for (let page = 1; page <= AUDIT_EXPORT_LIMIT / 50; page++) {
        const q = { ...query, page, pageSize: 50 };
        const result = serializeAuditPage(await this.owner.listInTransaction(scope, kind, q), kind, q);
        if (result.total > AUDIT_EXPORT_LIMIT) throw new ConflictException("Audit export exceeds 500 rows; narrow the time range or filters");
        total ??= result.total;
        if (result.total !== total || result.items.length !== Math.min(50, total - rows.length)) {
          throw new ServiceUnavailableException("Business audit export unavailable");
        }
        rows.push(...result.items);
        if (rows.length === total) return serializeAuditExport(rows, kind, query);
      }
      throw new ServiceUnavailableException("Business audit export unavailable");
    });
  }
}
