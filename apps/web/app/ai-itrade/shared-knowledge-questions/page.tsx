import { BusinessWorkspaceHost } from "../_host/business-workspace-host";
import { routeId, type RecordRouteProps } from "../_host/record-route";
export default async function SharedKnowledgeQuestionsPage({ searchParams }: RecordRouteProps) {
  const q = await searchParams;
  return <BusinessWorkspaceHost module="shared-knowledge-questions" initialEnterpriseId={routeId(q.enterpriseId)} initialSharedQuestionHistory={q.view === "history"} />;
}
