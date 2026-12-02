import { HttpException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessAction, BusinessScope } from "../business-access/types";
import { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
import { GovernanceDomainService } from "./domain.service";
import { GovernanceError } from "./errors";
import { governanceExportDto, governanceMutationDto, governanceRuleId, governanceViewDto } from "./lakehouse-governance.dto";
import { ITRADE_LAKEHOUSE_GOVERNANCE_REPOSITORY, type GovernanceRepository } from "./store";

@Injectable()
export class LakehouseGovernanceService {
  private readonly domain: GovernanceDomainService;
  constructor(@Inject(ITRADE_BUSINESS_ACCESS) private readonly access: BusinessAccessPort,
    @Inject(ITRADE_LAKEHOUSE_GOVERNANCE_REPOSITORY) repository: GovernanceRepository) { this.domain = new GovernanceDomainService(repository); }
  private async respond<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) { if (error instanceof GovernanceError) throw new HttpException(error.message, error.status); throw error; }
  }
  private run<T>(request: ClientRequest, enterpriseId: string, action: BusinessAction, operation: (c: BusinessScope) => Promise<T>): Promise<T> {
    const claims = request.clientClaims;
    if (!claims || claims.sub !== request.client?.id) throw new UnauthorizedException("Governance session required");
    // Root extends the original Gate vocabulary and checks knowledge.manage plus the original action.
    // Gate rechecks live session/membership/permissions after work and before commit.
    return this.access.run(request, action, { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.governance-${action}` }, async c => {
      if (c.enterpriseId !== enterpriseId || c.memberId !== claims.sub || !c.projectId || !c.workspaceId || !c.tx) throw new ServiceUnavailableException("Governance scope unavailable");
      // Translate domain failures INSIDE Gate, so the original safeError retains 400/409/422.
      return this.respond(() => operation(c));
    });
  }
  view(request: ClientRequest, raw: unknown) {
    return this.respond(async () => { const d = governanceViewDto(raw); return this.run(request, d.enterpriseId, "view", c => this.domain.view(c, d.page, d.pageSize)); });
  }
  check(request: ClientRequest, raw: unknown) {
    return this.respond(async () => { const d = governanceMutationDto(raw); return this.run(request, d.enterpriseId, "operate", c => this.domain.mutate(c, d, "check", null)); });
  }
  repair(request: ClientRequest, rule: unknown, raw: unknown) {
    return this.respond(async () => { const d = governanceMutationDto(raw), id = governanceRuleId(rule); return this.run(request, d.enterpriseId, "operate", c => this.domain.mutate(c, d, "repair", id)); });
  }
  export(request: ClientRequest, raw: unknown) {
    return this.respond(async () => { const d = governanceExportDto(raw); return this.run(request, d.enterpriseId, "export", c => this.domain.export(c)); });
  }
}
