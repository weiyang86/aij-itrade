import type { ClientFilesService } from "../../../files/client-files.service";
import type { CampaignsService } from "../campaigns/campaigns.service";
import type { LeadsService } from "../leads/leads.service";
import type { BusinessQuestionsService } from "../business-questions/business-questions.service";
import type { EnterpriseKnowledgeService } from "../enterprise-knowledge/enterprise-knowledge.service";
import type { ITradeKnowledgeOwnerBridge } from "../enterprise-knowledge-owner.bridge";
import type { FixedAgentInput } from "../model-execution/fixed-agent-model.service";
import type { MarketingModelContext, MarketingModelResult } from "../model-execution/types";

export const ITRADE_SYSTEM_KNOWLEDGE_OWNERS = "ITRADE_SYSTEM_KNOWLEDGE_OWNERS";
export const ITRADE_SYSTEM_KNOWLEDGE_MODEL = "ITRADE_SYSTEM_KNOWLEDGE_MODEL";
export const ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL = "ITRADE_SYSTEM_KNOWLEDGE_CHAT_MODEL";
/** Original public services, called sequentially OUTSIDE any caller-owned transaction. */
export type SystemKnowledgeOwners = Readonly<{
  /** Server-owned FileAsset project code, distinct from BusinessScope.projectId (profile ID). */
  fileProjectId(): string;
  files: Pick<ClientFilesService, "list">;
  campaigns: Pick<CampaignsService, "list" | "detail" | "versions">;
  leads: Pick<LeadsService, "list" | "detail" | "findByContactName">;
  questions: Pick<BusinessQuestionsService, "list" | "detail">;
  knowledge: Pick<EnterpriseKnowledgeService, "queryUnified">;
  knowledgeOwner: Pick<ITradeKnowledgeOwnerBridge, "listQueryableVersionSources" | "readAuthorizedVersion" | "assertQueryAccess"> &
    Partial<Pick<ITradeKnowledgeOwnerBridge, "publishedVersion">>;
}>;
export type SystemKnowledgeModelInput = FixedAgentInput & { input: Readonly<{ question: string }> };
/** Root constructs the ORIGINAL ITradeFixedAgentModelService with the fixed specification. */
export interface SystemKnowledgeModel {
  submit(context: MarketingModelContext, input: SystemKnowledgeModelInput): Promise<MarketingModelResult>;
  read(context: MarketingModelContext, runId: string): Promise<MarketingModelResult>;
}
export type SystemKnowledgeChatModelInput = FixedAgentInput & { input: Readonly<{ question: string; contextJson: string; historyJson: string }> };
export interface SystemKnowledgeChatModel {
  submit(context: MarketingModelContext, input: SystemKnowledgeChatModelInput): Promise<MarketingModelResult>;
  read(context: MarketingModelContext, runId: string): Promise<MarketingModelResult>;
}
