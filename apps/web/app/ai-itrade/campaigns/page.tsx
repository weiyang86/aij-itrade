import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";

export default async function CampaignsPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="campaigns" initialCampaignId={routeId(query.campaignId)} initialPublicationId={routeId(query.publicationId)}
    initialLeadId={routeId(query.leadId)} initialEnterpriseId={routeId(query.enterpriseId)} />;
}
