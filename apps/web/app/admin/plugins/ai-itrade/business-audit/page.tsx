import { EnterpriseBusinessAuditHost } from "./host";
import type { RecordRouteProps } from "../../../../ai-itrade/_host/record-route";
export default async function Page({ searchParams }: RecordRouteProps) {
  return <EnterpriseBusinessAuditHost initialSelectors={await searchParams} testMode={process.env.APP_ENV === "test"} />;
}
