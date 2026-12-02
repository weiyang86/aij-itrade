import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
export default async function AnalysisPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="analysis" initialEnterpriseId={routeId(query.enterpriseId)} />;
}
