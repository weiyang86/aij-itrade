import { AdminBusinessLedgerHost } from "../ledger-host";
import { routeId, type RecordRouteProps } from "../../../../../ai-itrade/_host/record-route";
export default async function Page({ searchParams }: RecordRouteProps) {
  return <AdminBusinessLedgerHost kind="marketing" testMode={process.env.APP_ENV === "test"} initialEnterpriseId={routeId((await searchParams).enterpriseId)} initialRecordId={routeId((await searchParams).recordId)} />;
}
