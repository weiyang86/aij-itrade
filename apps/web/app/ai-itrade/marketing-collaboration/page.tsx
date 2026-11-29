import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";

export default async function MarketingCollaborationPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="collaboration" initialRecordId={routeId(query.recordId)} initialEnterpriseId={routeId(query.enterpriseId)} />;
}
