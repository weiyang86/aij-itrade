import { Inject, Injectable } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { ENTERPRISE_LEDGER_ACCESS, type EnterpriseLedgerAccessPort } from "./access.port";
import { emptyQuery, entityId, pageQuery } from "./dto";
import { EnterpriseLedgerRepository } from "./repository";

@Injectable()
export class EnterpriseLedgerService {
  private readonly repository = new EnterpriseLedgerRepository();
  constructor(@Inject(ENTERPRISE_LEDGER_ACCESS) private readonly access: EnterpriseLedgerAccessPort) {}
  directory(request: AdminRequest, input: unknown) {
    const query = pageQuery(input);
    return this.access.directory(request, scope => this.repository.directory(scope, query));
  }
  enterprise(request: AdminRequest, id: string, input: unknown) {
    entityId(id); emptyQuery(input);
    return this.access.run(request, { enterpriseId: id, action: "enterprise" }, scope => this.repository.enterprise(scope));
  }
  members(request: AdminRequest, id: string, input: unknown) {
    entityId(id); const query = pageQuery(input);
    return this.access.run(request, { enterpriseId: id, action: "members" }, scope => this.repository.members(scope, query));
  }
}
