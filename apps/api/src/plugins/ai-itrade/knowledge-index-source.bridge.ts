import { ForbiddenException } from "@nestjs/common";
import type { KnowledgeIndexSourcePort, IndexContext, SourcePurpose } from "./knowledge-index/ports";
import type { PageInput, SourceSelector, SourceSummary } from "./knowledge-index/types";
import type { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import { ITradeSavedKnowledgeSources, type SavedKnowledgeSource } from "./saved-knowledge-sources.bridge";

/** Adapts original saved-version authority to derived index contracts; never owns source ACLs. */
export class ITradeKnowledgeIndexSources implements KnowledgeIndexSourcePort {
  constructor(private readonly saved: ITradeSavedKnowledgeSources, private readonly owner: ITradeKnowledgeOwnerBridge,
    private readonly workspaces: Pick<WorkspaceContextService, "permissionsInTransaction" | "assertWritePermissionInTransaction">) {}
  async assertAccess(c: IndexContext, purpose: SourcePurpose) {
    await this.owner.assertQueryAccess(c);
    if (purpose === "manage") await this.workspaces.assertWritePermissionInTransaction(c.tx, c.memberId, c.workspaceId, "workspace.knowledge.manage");
  }
  async canManage(c: IndexContext) {
    const grants = await this.workspaces.permissionsInTransaction(c.tx, c.memberId, c.workspaceId);
    return grants.includes("workspace.knowledge.manage") && grants.includes("workspace.knowledge.query");
  }
  private summary(s: SavedKnowledgeSource): SourceSummary {
    return { source: { kind: s.kind, documentId: s.documentId, sourceRevision: s.sourceRevision, publicationId: s.publicationId ?? null },
      title: s.title, contentDigest: s.sourceChecksum, authorMemberId: s.authorMemberId,
      fileId: s.fileId, fileChecksum: s.fileChecksum, parserVersion: s.parserVersion, pages: s.pages };
  }
  async list(c: IndexContext, purpose: SourcePurpose, page: PageInput) {
    await this.assertAccess(c, purpose);
    const rows = await this.saved.candidates(c, purpose);
    return { ...page, total: rows.length, items: rows.slice((page.page - 1) * page.pageSize, page.page * page.pageSize).map(s => this.summary(s)) };
  }
  async read(c: IndexContext, selector: SourceSelector, purpose: SourcePurpose) {
    await this.assertAccess(c, purpose);
    if (selector.kind === "private" && selector.publicationId !== null) throw new ForbiddenException("Private source binding invalid");
    const source = await this.saved.read(c, { kind: selector.kind, documentId: selector.documentId,
      sourceRevision: selector.sourceRevision, ...(selector.publicationId === null ? {} : { publicationId: selector.publicationId }) }, purpose);
    return { ...this.summary(source), content: source.content };
  }
}
