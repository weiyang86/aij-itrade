import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope } from "../marketing-tasks/business-access.port";

export { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
export type CampaignScope = BusinessScope & { recordId?: string };
export type CampaignEvent = "campaign-create" | "campaign-ensure" | "campaign-list" | "campaign-read" | "campaign-update" | "campaign-versions";
/** The original gate owns mapping campaignId -> parent recordId before authorization, in its transaction. */
export interface CampaignBusinessAccess {
  run<T>(request: ClientRequest, action: "view" | "operate", selection: {
    enterpriseId: string; kind: "marketing-task"; event: `marketing-task.${CampaignEvent}`;
    recordId?: string; campaignId?: string;
  }, operation: (scope: CampaignScope) => Promise<T>): Promise<T>;
}
