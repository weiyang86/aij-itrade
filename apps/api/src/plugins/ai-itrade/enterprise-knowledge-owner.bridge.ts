import type { ModuleRef } from "@nestjs/core";
import { AiKnowledgeService } from "../aij-ai/ai-knowledge.service";
import type { AiKnowledgeApplicationOwner } from "../aij-ai/knowledge-application";
import type { KnowledgeOwnerContext } from "../aij-ai/knowledge-application";
import { NotFoundException } from "@nestjs/common";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import type { KnowledgeSharingRepository, OriginalKnowledgeSourcePort, SharingContext } from "./knowledge-sharing/ports";

/** Lazy forwarding only. Original AiKnowledgeService owns all document/question
 * data and uses the caller's transaction. No generic HTTP-method forwarding. */
export class ITradeKnowledgeOwnerBridge {
  constructor(private readonly modules: ModuleRef) {}
  private owner() { return this.modules.get(AiKnowledgeService, { strict: false }).application(); }
  private released(c: KnowledgeOwnerContext): KnowledgeOwnerContext {
    return { ...c, resolveIndexedSource: reference => this.modules.get<{ resolve(context: KnowledgeOwnerContext, ref: typeof reference): Promise<import("../aij-ai/knowledge-application").KnowledgeIndexedVersion> }>(
      "ITRADE_INDEXED_KNOWLEDGE_SOURCE_RESOLVER", { strict: false }).resolve(c, reference), resolvePublishedSource: async reference => {
      const metadata = this.modules.get<KnowledgeSharingRepository>("ITRADE_KNOWLEDGE_SHARING_REPOSITORY", { strict: false });
      const sources = this.modules.get<OriginalKnowledgeSourcePort>("ITRADE_ORIGINAL_KNOWLEDGE_SOURCE", { strict: false });
      const permissions = await this.modules.get(WorkspaceContextService, { strict: false }).permissionsInTransaction(c.tx, c.memberId, c.workspaceId);
      const scope: SharingContext = { ...c, permissions, event: "source" };
      const p = await metadata.publication(scope, reference.publicationId);
      if (!p || p.documentId !== reference.documentId || p.sourceRevision !== reference.revision || p.sourceDigest !== reference.sourceDigest ||
          p.projectId !== c.projectId || p.enterpriseId !== c.enterpriseId || p.workspaceId !== c.workspaceId || !p.current || p.status !== "published" || p.withdrawnAt !== null)
        throw new NotFoundException("Knowledge release unavailable");
      const r = await metadata.request(scope, p.requestId);
      if (!r || r.authorMemberId !== reference.authorMemberId) throw new NotFoundException("Knowledge release unavailable");
      // The original source adapter checks exact approval, live release and actor
      // permissions before/after reading the immutable version, in this same tx.
      await sources.readVersion(scope, r, { kind: "publication", request: r, publication: p });
      // Source -> publication row order. A shared row lock keeps withdrawal or
      // replacement from committing through this read/result transaction, while
      // readers remain compatible (no exclusive lock before question row locks).
      const locked = await c.tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.ai_itrade_knowledge_share_publication
        WHERE id=${p.id}::uuid AND project_id=${c.projectId} AND enterprise_id=${c.enterpriseId} AND workspace_id=${c.workspaceId}
          AND current AND status='published' AND withdrawn_at IS NULL FOR SHARE`;
      if (locked.length !== 1) throw new NotFoundException("Knowledge release unavailable");
      return sources.readVersion(scope, r, { kind: "publication", request: r, publication: p });
    } };
  }
  assertAvailable() { if (!this.owner()) throw new Error("Original knowledge owner unavailable"); }
  publishedVersion(c: KnowledgeOwnerContext, reference: Parameters<NonNullable<KnowledgeOwnerContext["resolvePublishedSource"]>>[0]) {
    return this.released(c).resolvePublishedSource!(reference);
  }
  list(...args: Parameters<AiKnowledgeApplicationOwner["list"]>) { return this.owner().list(...args); }
  create(...args: Parameters<AiKnowledgeApplicationOwner["create"]>) { return this.owner().create(...args); }
  findByChecksum(...args: Parameters<AiKnowledgeApplicationOwner["findByChecksum"]>) { return this.owner().findByChecksum(...args); }
  importFile(...args: Parameters<AiKnowledgeApplicationOwner["importFile"]>) { return this.owner().importFile(...args); }
  importExtractedFile(...args: Parameters<AiKnowledgeApplicationOwner["importExtractedFile"]>) { return this.owner().importExtractedFile(...args); }
  read(...args: Parameters<AiKnowledgeApplicationOwner["read"]>) { return this.owner().read(...args); }
  selectedSourceMetadata(...args: Parameters<AiKnowledgeApplicationOwner["selectedSourceMetadata"]>) { return this.owner().selectedSourceMetadata(...args); }
  assertQueryAccess(...args: Parameters<AiKnowledgeApplicationOwner["assertQueryAccess"]>) { return this.owner().assertQueryAccess(...args); }
  listVersionSources(...args: Parameters<AiKnowledgeApplicationOwner["listVersionSources"]>) { return this.owner().listVersionSources(...args); }
  listQueryableVersionSources(...args: Parameters<AiKnowledgeApplicationOwner["listQueryableVersionSources"]>) { return this.owner().listQueryableVersionSources(...args); }
  readAuthorizedVersion(...args: Parameters<AiKnowledgeApplicationOwner["readAuthorizedVersion"]>) { return this.owner().readAuthorizedVersion(...args); }
  update(...args: Parameters<AiKnowledgeApplicationOwner["update"]>) { return this.owner().update(...args); }
  query(...args: Parameters<AiKnowledgeApplicationOwner["query"]>) { return this.owner().query(...args); }
  source(...args: Parameters<AiKnowledgeApplicationOwner["source"]>) { return this.owner().source(...args); }
  documentVersions(...args: Parameters<AiKnowledgeApplicationOwner["documentVersions"]>) { return this.owner().documentVersions(...args); }
  documentVersion(...args: Parameters<AiKnowledgeApplicationOwner["documentVersion"]>) { return this.owner().documentVersion(...args); }
  submitQuestion(...args: Parameters<AiKnowledgeApplicationOwner["submitQuestion"]>) { return this.owner().submitQuestion(...args); }
  queryUnified(c: KnowledgeOwnerContext, input: string, publications: import("../aij-ai/knowledge-application").KnowledgePublishedSource[]) { return this.owner().queryUnified(this.released(c), input, publications); }
  submitUnifiedQuestion(c: KnowledgeOwnerContext, input: Parameters<AiKnowledgeApplicationOwner["submitUnifiedQuestion"]>[1]) { return this.owner().submitUnifiedQuestion(this.released(c), input); }
  listUnifiedQuestions(c: KnowledgeOwnerContext, page: { page: number; pageSize: number }) { return this.owner().listUnifiedQuestions(this.released(c), page); }
  submitSelectedQuestion(...args: Parameters<AiKnowledgeApplicationOwner["submitSelectedQuestion"]>) { return this.owner().submitSelectedQuestion(...args); }
  submitPublishedQuestion(c: KnowledgeOwnerContext, input: Parameters<AiKnowledgeApplicationOwner["submitPublishedQuestion"]>[1]) {
    return this.owner().submitPublishedQuestion(this.released(c), input);
  }
  submitIndexedQuestion(c: KnowledgeOwnerContext, input: Parameters<AiKnowledgeApplicationOwner["submitIndexedQuestion"]>[1]) {
    return this.owner().submitIndexedQuestion(this.released(c), input);
  }
  indexedQuestionReference(c: KnowledgeOwnerContext, id: string) { return this.owner().indexedQuestionReference(this.released(c), id); }
  listIndexedQuestions(c: KnowledgeOwnerContext, query: { page: number; pageSize: number }) { return this.owner().listIndexedQuestions(this.released(c), query); }
  listQuestions(...args: Parameters<AiKnowledgeApplicationOwner["listQuestions"]>) { return this.owner().listQuestions(...args); }
  readQuestion(c: KnowledgeOwnerContext, id: string) { return this.owner().readQuestion(this.released(c), id); }
  citation(c: KnowledgeOwnerContext, questionId: string, documentId: string) { return this.owner().citation(this.released(c), questionId, documentId); }
  prepareQuestion(c: KnowledgeOwnerContext, id: string) { return this.owner().prepareQuestion(this.released(c), id); }
  bindRun(c: KnowledgeOwnerContext, id: string, input: Parameters<AiKnowledgeApplicationOwner["bindRun"]>[2]) { return this.owner().bindRun(this.released(c), id, input); }
  settleQuestion(c: KnowledgeOwnerContext, id: string, input: Parameters<AiKnowledgeApplicationOwner["settleQuestion"]>[2]) { return this.owner().settleQuestion(this.released(c), id, input); }
}
