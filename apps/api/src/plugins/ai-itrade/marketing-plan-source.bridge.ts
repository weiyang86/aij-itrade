import type { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import type { BusinessScope } from "./marketing-tasks/business-access.port";
import type { MarketingPlanSourcePort, PlanSourceContext } from "./marketing-plan/ports";
import type { SourceSelector, ResolvedPlanSource, PlanSourceBinding } from "./marketing-plan/types";
import type { KnowledgeOwnerContext } from "../aij-ai/knowledge-application";
import { ITradeSavedKnowledgeSources, type SavedKnowledgeSource } from "./saved-knowledge-sources.bridge";

/** Original live actor/source readers only; task assignment never impersonates a private-source author. */
export class ITradeMarketingPlanSources implements MarketingPlanSourcePort {
  constructor(private readonly saved: ITradeSavedKnowledgeSources,
    private readonly workspaces: Pick<WorkspaceContextService, "permissionsInTransaction">) {}
  private context(c: PlanSourceContext): KnowledgeOwnerContext { return { ...c, visibility: "own" }; }
  private resolved(s: SavedKnowledgeSource): ResolvedPlanSource {
    return { kind: s.kind, documentId: s.documentId, sourceRevision: s.sourceRevision,
      ...(s.publicationId ? { publicationId: s.publicationId } : {}), title: s.title, content: s.content,
      contentSha256: s.sourceChecksum, authorMemberId: s.authorMemberId, fileId: s.fileId,
      fileChecksum: s.fileChecksum, parserVersion: s.parserVersion, pages: s.pages };
  }
  async read(c: PlanSourceContext, selector: SourceSelector) { return this.resolved(await this.saved.read(this.context(c), selector)); }
  async list(c: PlanSourceContext, page: number, pageSize: number) {
    const rows = [...await this.saved.candidates(this.context(c), "query")].sort((a, b) =>
      Date.parse(b.savedAt) - Date.parse(a.savedAt) || a.documentId.localeCompare(b.documentId)
      || b.sourceRevision - a.sourceRevision || a.kind.localeCompare(b.kind) || (a.publicationId ?? "").localeCompare(b.publicationId ?? ""));
    const bindings: PlanSourceBinding[] = rows.map(s => ({ sourceId: s.documentId, kind: s.kind, documentId: s.documentId,
      sourceRevision: s.sourceRevision, publicationId: s.publicationId ?? null, title: s.title, contentSha256: s.sourceChecksum,
      authorMemberId: s.authorMemberId, fileId: s.fileId, fileChecksum: s.fileChecksum, parserVersion: s.parserVersion, pages: s.pages }));
    return { page, pageSize, total: bindings.length, items: bindings.slice((page - 1) * pageSize, page * pageSize) };
  }
  async capabilities(c: BusinessScope) {
    const grants = await this.workspaces.permissionsInTransaction(c.tx, c.memberId, c.workspaceId);
    return { canOperate: grants.includes("plugin.ai-itrade.enterprise.operate"), canExport: grants.includes("plugin.ai-itrade.enterprise.export"),
      canExecute: grants.includes("workspace.ai.execute") && grants.includes("workspace.ai.read") };
  }
}
