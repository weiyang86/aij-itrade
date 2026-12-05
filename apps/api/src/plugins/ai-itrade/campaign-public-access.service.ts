import { HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { PrismaService } from "../../prisma/prisma.service";
import type { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import type { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import type { PublicCampaignAccess, PublicCampaignAccessScope, PublicCampaignRequest } from "./campaign-publication/campaign-publication.ports";
import { markFailureAudited } from "./entry-audit";

const missing = () => new NotFoundException("Published campaign unavailable");
const unavailable = () => new ServiceUnavailableException("Published campaign unavailable");
const id = (v: string) => /^[A-Za-z0-9_-]{1,128}$/.test(v);
type ActorInput = Parameters<PublicCampaignAccess["assertActors"]>[1];

/** Anonymous access to an approved publication, not an artificial ClientMember
 * session. Live actor permissions are rechecked through the original RBAC owner. */
export class ITradePublicCampaignAccess implements PublicCampaignAccess {
  constructor(private readonly prisma: Pick<PrismaService, "$transaction" | "auditLog">,
    private readonly plugins: Pick<PluginRuntimeAccessService, "projectId" | "assertEnabledInTransaction">,
    private readonly workspaces: Pick<WorkspaceContextService, "assertWritePermissionInTransaction">) {}

  async auditEntryRejection(request: PublicCampaignRequest): Promise<void> {
    await this.prisma.auditLog.create({ data: { module: "ai-itrade-business", action: "marketing-task.public-entry-rejected", status: "failed",
      method: request.method === "POST" ? "POST" : "GET", path: "/api/public/plugins/ai-itrade/campaigns/:slug",
      resourceType: "campaign-publication", requestSummary: {
        correlationId: typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(request.correlationId) ? request.correlationId : null } } });
    markFailureAudited(request);
  }

  async run<T>(request: PublicCampaignRequest, operation: (scope: PublicCampaignAccessScope) => Promise<T>): Promise<T> {
    let projectId: string | undefined;
    const audit = (status: "success" | "failed"): Prisma.AuditLogCreateInput => ({
      module: "ai-itrade-business", action: request.method === "POST" ? "marketing-task.public-lead-access" : "marketing-task.public-campaign-read", status,
      method: request.method === "POST" ? "POST" : "GET", path: "/api/public/plugins/ai-itrade/campaigns/:slug",
      resourceType: "campaign-publication", requestSummary: { ...(projectId ? { projectId } : {}),
        correlationId: typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(request.correlationId) ? request.correlationId : null },
    });
    try {
      return await this.prisma.$transaction(async tx => {
        projectId = await this.lifecycle(tx);
        const result = await operation(Object.freeze({ tx, projectId }));
        if (await this.lifecycle(tx) !== projectId) throw missing();
        await tx.auditLog.create({ data: audit("success") });
        return result;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 5000, timeout: 10000 });
    } catch (error) {
      // The same owner records failure after rollback; never retain form values,
      // IP, public slug, exception text or invented anonymous identity.
      try { await this.prisma.auditLog.create({ data: audit("failed") }); markFailureAudited(request); } catch { throw unavailable(); }
      if (error instanceof HttpException && [400, 409, 429].includes(error.getStatus())) throw error;
      if (error instanceof HttpException && [401, 403, 404].includes(error.getStatus())) throw missing();
      throw unavailable();
    }
  }

  private async lifecycle(tx: Prisma.TransactionClient): Promise<string> {
    const projectId = await this.plugins.projectId(tx);
    await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT p.id FROM public.project_profile p
      JOIN public.organization_profile o ON o.id=p.organization_id
      JOIN public.plugin_installation i ON i.project_id=p.id AND i.plugin_code='ai-itrade' AND i.status='enabled'
      WHERE p.id=${projectId} AND p.status='active' AND p.deleted_at IS NULL AND o.status='active' AND o.deleted_at IS NULL
      FOR SHARE OF p,o,i`;
    if (rows.length !== 1) throw missing();
    return projectId;
  }

  async assertActors(scope: PublicCampaignAccessScope, input: ActorInput): Promise<void> {
    if (![input.enterpriseId,input.workspaceId,input.publisherMemberId,input.sourceRecordId].every(id)
      || (input.publicationMode === "direct" ? input.reviewerMemberId !== null : !input.reviewerMemberId || !id(input.reviewerMemberId))) throw missing();
    // Match the business gate's project -> enterprise -> original membership /
    // grants -> original parent order. No grant is inferred from approval status.
    const actors: { id: string; role: string }[] = [];
    for (const actor of [...new Set([input.publisherMemberId, ...(input.reviewerMemberId ? [input.reviewerMemberId] : [])])].sort()) {
      const rows = await scope.tx.$queryRaw<{ homeId: string; homeWorkspace: string }[]>`
        SELECT e.id AS "homeId",e.workspace_id AS "homeWorkspace" FROM public.ai_itrade_member_home h
          JOIN public.ai_itrade_enterprise e ON e.id=h.home_enterprise_id AND e.project_id=h.project_id
          JOIN public.ai_itrade_enterprise target ON target.id=${input.enterpriseId} AND target.project_id=e.project_id
        WHERE h.project_id=${scope.projectId} AND h.member_id=${actor} AND e.status='active'
          AND target.status='active' AND target.workspace_id=${input.workspaceId} FOR SHARE OF h,e,target`;
      if (rows.length !== 1) throw missing();
      const home = rows[0];
      for (const workspace of [...new Set([home.homeWorkspace, input.workspaceId])].sort()) {
        await this.workspaces.assertWritePermissionInTransaction(scope.tx, actor, workspace, "workspace.context.read");
        if (workspace === input.workspaceId) {
          await this.workspaces.assertWritePermissionInTransaction(scope.tx, actor, workspace, "plugin.ai-itrade.enterprise.operate");
          if (input.publicationMode === "direct") await this.workspaces.assertWritePermissionInTransaction(scope.tx, actor, workspace, "plugin.ai-itrade.campaign.publish");
          if (actor === input.reviewerMemberId) await this.workspaces.assertWritePermissionInTransaction(scope.tx, actor, workspace, "plugin.ai-itrade.campaign.review");
        }
      }
      const member = await scope.tx.clientWorkspaceMembership.findFirst({ where: { memberId: actor, workspaceId: home.homeWorkspace,
        status: "active", disabledAt: null, removedAt: null, deletedAt: null, role: { is: { status: "active", deletedAt: null } },
        member: { is: { status: "active", deletedAt: null, emailVerifiedAt: { not: null } } } }, select: { role: { select: { code: true } } } });
      const role = member?.role.code;
      if (!["ai-itrade-admin", "ai-itrade-operator", "ai-itrade-user"].includes(role ?? "")
        || (role !== "ai-itrade-admin" && home.homeId !== input.enterpriseId)) throw missing();
      actors.push({ id: actor, role: role! });
    }
    const parents = await scope.tx.$queryRaw<{ owner: string }[]>`SELECT owner_member_id AS owner FROM public.ai_itrade_scoped_record
      WHERE id=${input.sourceRecordId} AND project_id=${scope.projectId} AND enterprise_id=${input.enterpriseId}
        AND kind='marketing-task' AND status='active' FOR SHARE`;
    if (parents.length !== 1) throw missing();
    for (const actor of actors) {
      if (actor.role === "ai-itrade-user" && parents[0].owner !== actor.id) {
        const assignments = await scope.tx.$queryRaw<{ member_id: string }[]>`SELECT member_id FROM public.ai_itrade_record_assignment
          WHERE project_id=${scope.projectId} AND enterprise_id=${input.enterpriseId} AND record_id=${input.sourceRecordId} AND member_id=${actor.id} FOR SHARE`;
        if (assignments.length !== 1) throw missing();
      }
    }
  }
}
