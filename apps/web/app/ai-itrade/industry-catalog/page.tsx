import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
export default async function IndustryCatalogPage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="industry-catalog" initialEnterpriseId={routeId(query.enterpriseId)}
    initialCorrectionRowId={routeId(query.correctionRowId)}
    catalogCorrectionsEnabled={process.env.AI_ITRADE_CATALOG_CORRECTIONS_ENABLED === "true"}
    industryCatalogEnabled={process.env.AI_ITRADE_INDUSTRY_CATALOG_ENABLED === "true"} />;
}
