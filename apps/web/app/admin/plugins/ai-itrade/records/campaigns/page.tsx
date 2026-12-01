import { AdminCampaignLeadsHost } from "../campaign-leads-host";
import { routeId, type RecordRouteProps } from "../../../../../ai-itrade/_host/record-route";
export default async function Page({searchParams}: RecordRouteProps) {
  const q = await searchParams;
  return <AdminCampaignLeadsHost kind="campaign" testMode={process.env.APP_ENV === "test"}
    initialEnterpriseId={routeId(q.enterpriseId)} initialRecordId={routeId(q.recordId)} />;
}
