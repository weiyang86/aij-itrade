import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope } from "../marketing-tasks/business-access.port";

export { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
export const CAMPAIGN_REVIEW_PERMISSION = "plugin.ai-itrade.campaign.review";
export type CampaignReviewScope = BusinessScope & { recordId?: string };
export type CampaignReviewEvent = "campaign-review-submit" | "campaign-review-list" | "campaign-review-read" | "campaign-review-decide";
/** Original gate resolves campaign -> parent and owns session/RBAC/AuditLog/transaction.
 * Decide requires BOTH operate and CAMPAIGN_REVIEW_PERMISSION before/after operation.
 * Review never widens parent visibility. A missing adapter must fail closed.
 */
export interface CampaignReviewBusinessAccess {
  run<T>(request: ClientRequest, action: "view" | "operate", selection: {
    enterpriseId: string; kind: "marketing-task"; event: `marketing-task.${CampaignReviewEvent}`; campaignId?: string;
  }, operation: (scope: CampaignReviewScope) => Promise<T>): Promise<T>;
}
