import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
export default async function BusinessReviewsPage({ searchParams }: RecordRouteProps) {
  const q = await searchParams;
  return <BusinessWorkspaceHost module="reviews" initialEnterpriseId={routeId(q.enterpriseId)} />;
}
