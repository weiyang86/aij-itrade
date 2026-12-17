import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";

export default async function ApplicationCenterPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="app-center" initialEnterpriseId={routeId(query.enterpriseId)} />;
}
