import type { ModuleRef } from "@nestjs/core";
import { AiKnowledgeService } from "../aij-ai/ai-knowledge.service";
import type { AiKnowledgeApplicationOwner } from "../aij-ai/knowledge-application";

/** Lazy forwarding only. Original AiKnowledgeService owns all document/question
 * data and uses the caller's transaction. No generic HTTP-method forwarding. */
export class ITradeKnowledgeOwnerBridge {
  constructor(private readonly modules: ModuleRef) {}
  private owner() { return this.modules.get(AiKnowledgeService, { strict: false }).application(); }
  assertAvailable() { if (!this.owner()) throw new Error("Original knowledge owner unavailable"); }
  list(...args: Parameters<AiKnowledgeApplicationOwner["list"]>) { return this.owner().list(...args); }
  create(...args: Parameters<AiKnowledgeApplicationOwner["create"]>) { return this.owner().create(...args); }
  importFile(...args: Parameters<AiKnowledgeApplicationOwner["importFile"]>) { return this.owner().importFile(...args); }
  read(...args: Parameters<AiKnowledgeApplicationOwner["read"]>) { return this.owner().read(...args); }
  selectedSourceMetadata(...args: Parameters<AiKnowledgeApplicationOwner["selectedSourceMetadata"]>) { return this.owner().selectedSourceMetadata(...args); }
  assertQueryAccess(...args: Parameters<AiKnowledgeApplicationOwner["assertQueryAccess"]>) { return this.owner().assertQueryAccess(...args); }
  listVersionSources(...args: Parameters<AiKnowledgeApplicationOwner["listVersionSources"]>) { return this.owner().listVersionSources(...args); }
  readAuthorizedVersion(...args: Parameters<AiKnowledgeApplicationOwner["readAuthorizedVersion"]>) { return this.owner().readAuthorizedVersion(...args); }
  update(...args: Parameters<AiKnowledgeApplicationOwner["update"]>) { return this.owner().update(...args); }
  query(...args: Parameters<AiKnowledgeApplicationOwner["query"]>) { return this.owner().query(...args); }
  source(...args: Parameters<AiKnowledgeApplicationOwner["source"]>) { return this.owner().source(...args); }
  documentVersions(...args: Parameters<AiKnowledgeApplicationOwner["documentVersions"]>) { return this.owner().documentVersions(...args); }
  documentVersion(...args: Parameters<AiKnowledgeApplicationOwner["documentVersion"]>) { return this.owner().documentVersion(...args); }
  submitQuestion(...args: Parameters<AiKnowledgeApplicationOwner["submitQuestion"]>) { return this.owner().submitQuestion(...args); }
  submitSelectedQuestion(...args: Parameters<AiKnowledgeApplicationOwner["submitSelectedQuestion"]>) { return this.owner().submitSelectedQuestion(...args); }
  listQuestions(...args: Parameters<AiKnowledgeApplicationOwner["listQuestions"]>) { return this.owner().listQuestions(...args); }
  readQuestion(...args: Parameters<AiKnowledgeApplicationOwner["readQuestion"]>) { return this.owner().readQuestion(...args); }
  citation(...args: Parameters<AiKnowledgeApplicationOwner["citation"]>) { return this.owner().citation(...args); }
  prepareQuestion(...args: Parameters<AiKnowledgeApplicationOwner["prepareQuestion"]>) { return this.owner().prepareQuestion(...args); }
  bindRun(...args: Parameters<AiKnowledgeApplicationOwner["bindRun"]>) { return this.owner().bindRun(...args); }
  settleQuestion(...args: Parameters<AiKnowledgeApplicationOwner["settleQuestion"]>) { return this.owner().settleQuestion(...args); }
}
