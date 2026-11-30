import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
export default async function TradeCollaborationPage({ searchParams }: RecordRouteProps) {
  const q = await searchParams;
  return <BusinessWorkspaceHost module="trade-collaboration" initialRecordId={routeId(q.recordId)} initialEnterpriseId={routeId(q.enterpriseId)} />;
}
