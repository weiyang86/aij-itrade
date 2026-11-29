import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";

export default async function EnterpriseKnowledgePage({ searchParams }: RecordRouteProps) {
  const query = await searchParams;
  return <BusinessWorkspaceHost module="knowledge" initialEnterpriseId={routeId(query.enterpriseId)}
    knowledgeQuestionsEnabled={process.env.AI_ITRADE_KNOWLEDGE_QUESTIONS_ENABLED === "true"} />;
}
