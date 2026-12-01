import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
import { searchText } from "../_components/business-search/model";

export default async function SearchPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  const q = searchText(query.q);
  const number = (value: unknown, max: number, fallback: number) => typeof value === "string" && /^[1-9][0-9]*$/.test(value)
    && Number.isSafeInteger(Number(value)) && Number(value) <= max ? Number(value) : fallback;
  return <BusinessWorkspaceHost module="search" initialEnterpriseId={routeId(query.enterpriseId)}
    initialSearchQuery={{ kind: query.kind === "trade-document" ? "trade-document" : "marketing-task",
      ...(q ? { q } : {}), page: number(query.page, 10000, 1), pageSize: number(query.pageSize, 50, 20) }} />;
}
