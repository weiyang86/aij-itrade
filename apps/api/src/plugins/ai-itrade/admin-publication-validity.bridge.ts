import { HttpException, NotFoundException } from "@nestjs/common";
import type { AdminBusinessScope } from "./admin-ledger/access.port";
import type { AdminPublicationValidity } from "./admin-campaign-leads/access.port";
import type { CampaignPublicationService } from "./campaign-publication/campaign-publication.service";

/** Read-only projection through the ORIGINAL public eligibility rules, on the original Admin transaction. */
export class ITradeAdminPublicationValidity implements AdminPublicationValidity {
  constructor(private readonly owner: CampaignPublicationService) {}
  async current(scope: AdminBusinessScope, selection: { campaignId: string; publicationId: string }) {
    const [row] = await scope.tx.$queryRaw<{ public_slug: string; status: string }[]>`SELECT public_slug,status
      FROM public.ai_itrade_campaign_publication WHERE id=${selection.publicationId} AND campaign_id=${selection.campaignId}
        AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId}`;
    if (!row) return { currentValidity: "invalid" as const, reason: "source-unavailable" as const };
    if (row.status === "withdrawn") return { currentValidity: "invalid" as const, reason: "withdrawn" as const };
    try {
      await this.owner.withPublishedInTransaction(scope, row.public_slug, async published => {
        if (published.publicationId !== selection.publicationId || published.campaignId !== selection.campaignId
          || published.enterpriseId !== scope.enterpriseId || published.workspaceId !== scope.workspaceId) throw new NotFoundException();
      });
      return { currentValidity: "valid" as const, reason: "current" as const };
    } catch (error) {
      if (error instanceof HttpException && [401,403,404].includes(error.getStatus()))
        return { currentValidity: "invalid" as const, reason: "source-unavailable" as const };
      throw error; // SQL/storage/audit faults must not become a false validity success.
    }
  }
}
