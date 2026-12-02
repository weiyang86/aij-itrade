import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
export default async function CommunicationPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="communication" initialEnterpriseId={routeId(query.enterpriseId)} initialLeadId={routeId(query.leadId)} />;
}
