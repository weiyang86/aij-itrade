import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import type { BusinessAccessPort } from "./business-access/types";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import { SHARING_PERMISSION, type KnowledgeSharingAccessPort, type KnowledgeSharingRepository, type OriginalKnowledgeSourcePort,
  type SharingContext, type SharingScope, type SharingSelection, type SourceAuthority, type SourceReference } from "./knowledge-sharing/ports";

/** Original Gate and RBAC transaction; selector IDs are resolved only by the original-source adapter and metadata owner. */
export class ITradeKnowledgeSharingAccess implements KnowledgeSharingAccessPort {
  constructor(private readonly original: BusinessAccessPort,
    private readonly workspaces: Pick<WorkspaceContextService, "permissionsInTransaction">,
    private readonly originalOwnerAvailable: () => void) {}
  run<T>(request: ClientRequest, action: "view" | "operate", selection: SharingSelection,
    operation: (scope: SharingScope) => Promise<T>): Promise<T> {
    if (typeof this.originalOwnerAvailable !== "function") throw new ServiceUnavailableException("Original knowledge owner unavailable");
    this.originalOwnerAvailable();
    return this.original.run(request, action, { enterpriseId: selection.enterpriseId, kind: "enterprise-knowledge", event: selection.event }, async scope => {
      const permissions = await this.workspaces.permissionsInTransaction(scope.tx, scope.memberId, scope.workspaceId);
      const result = await operation({ ...scope, permissions });
      if (["sharing-apply", "sharing-decision", "sharing-publish", "sharing-withdraw"].some(event => selection.event.endsWith("." + event))) {
        if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string" || !/^[a-f0-9-]{36}$/.test(result.id))
          throw new ServiceUnavailableException("Knowledge sharing audit binding unavailable");
        const data = result as Record<string, unknown>;
        await scope.tx.auditLog.create({ data: { module: "ai-itrade-knowledge-sharing", action: selection.event,
          userId: scope.memberId, workspaceId: scope.workspaceId, status: "success", method: "POST",
          path: "/api/client/plugins/ai-itrade/knowledge-sharing", resourceType: "knowledge-sharing-request", resourceId: result.id,
          requestSummary: { projectId: scope.projectId, enterpriseId: scope.enterpriseId, correlationId: request.correlationId ?? "unavailable" },
          afterData: { requestId: result.id, documentId: typeof data.documentId === "string" ? data.documentId : null,
            sourceRevision: typeof data.sourceRevision === "number" ? data.sourceRevision : null,
            requestRevision: typeof data.revision === "number" ? data.revision : null, status: typeof data.status === "string" ? data.status : null } } });
      }
      const current = await this.workspaces.permissionsInTransaction(scope.tx, scope.memberId, scope.workspaceId);
      this.originalOwnerAvailable();
      if (JSON.stringify(current) !== JSON.stringify(permissions)) throw new ForbiddenException("Knowledge permissions changed");
      return result as T;
    });
  }
}

/** Current actor + validated business authority, then exact original immutable version. No borrowed author claims or copied body. */
export class ITradeOriginalSharingSources implements OriginalKnowledgeSourcePort {
  constructor(private readonly original: ITradeKnowledgeOwnerBridge, private readonly metadata: KnowledgeSharingRepository) {}
  private context(c: SharingContext) { return { ...c, visibility: "own" as const }; }
  listManageable(c: SharingContext, page: { page: number; pageSize: number }) { return this.original.listVersionSources(this.context(c), page); }
  readCurrentForApply(c: SharingContext, input: { documentId: string; sourceRevision: number }) {
    return this.original.readAuthorizedVersion(this.context(c), { ...input, authorMemberId: c.memberId, currentOnly: true }, SHARING_PERMISSION.manage, async () => {
      if (!c.permissions.includes(SHARING_PERMISSION.manage)) throw new ForbiddenException("Knowledge manage permission required");
    });
  }
  readVersion(c: SharingContext, reference: SourceReference, authority: SourceAuthority) {
    const assert = async () => {
      const r = await this.metadata.request(c, authority.request.id);
      if (!r || r.projectId !== c.projectId || r.enterpriseId !== c.enterpriseId || r.workspaceId !== c.workspaceId ||
        r.documentId !== reference.documentId || r.sourceRevision !== reference.sourceRevision || r.sourceDigest !== reference.sourceDigest ||
        r.authorMemberId !== reference.authorMemberId || r.applicantMemberId !== authority.request.applicantMemberId) throw new NotFoundException("Knowledge release unavailable");
      const has = (...codes: string[]) => { if (codes.some(code => !c.permissions.includes(code))) throw new ForbiddenException("Knowledge permission denied"); };
      const independentApproved = () => {
        if (r.status !== "approved" || r.decision?.decision !== "approve" || r.decision.reviewerMemberId === r.authorMemberId ||
          r.decision.reviewerMemberId === r.applicantMemberId) throw new ConflictException("Knowledge approval unavailable");
      };
      if (authority.kind === "request") {
        if (authority.purpose === "review") {
          has(SHARING_PERMISSION.operate, SHARING_PERMISSION.review, SHARING_PERMISSION.query);
          if (c.memberId === r.authorMemberId || c.memberId === r.applicantMemberId) throw new ForbiddenException("Independent reviewer required");
        } else {
          has(SHARING_PERMISSION.manage);
          if (c.memberId !== r.authorMemberId && c.memberId !== r.applicantMemberId) throw new ForbiddenException("Source ownership required");
          if (["publish", "withdraw"].includes(authority.purpose)) { has(SHARING_PERMISSION.operate, SHARING_PERMISSION.publish); independentApproved(); }
        }
      } else {
        has(SHARING_PERMISSION.query); independentApproved();
        const p = await this.metadata.publication(c, authority.publication.id);
        if (!p || !p.current || p.status !== "published" || p.withdrawnAt !== null || p.requestId !== r.id ||
          p.projectId !== c.projectId || p.enterpriseId !== c.enterpriseId || p.workspaceId !== c.workspaceId || p.documentId !== r.documentId ||
          p.sourceRevision !== r.sourceRevision || p.sourceDigest !== r.sourceDigest) throw new NotFoundException("Knowledge release unavailable");
      }
    };
    const permission = authority.kind === "request" && authority.purpose !== "review" ? SHARING_PERMISSION.manage : SHARING_PERMISSION.query;
    return this.original.readAuthorizedVersion(this.context(c), reference, permission, assert);
  }
}
