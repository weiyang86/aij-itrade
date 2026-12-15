import {
  BadRequestException, ForbiddenException, HttpException, Injectable, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientAuthService } from "../../../client-auth/client-auth.service";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { WorkspaceContextService } from "../../../client-workspaces/workspace-context.service";
import type { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import type { PrismaService } from "../../../prisma/prisma.service";
import { evaluateEnterpriseScope } from "../enterprise-scope/enterprise-scope";
import type { EnterpriseRole, ServerVerifiedEnterpriseContext } from "../enterprise-scope/types";
import type { BusinessAccessPort, BusinessAction, BusinessScope, BusinessSelection } from "./types";
import { markFailureAudited, type ITradeEntryAudit } from "../entry-audit";

const permission = {
  view: "workspace.context.read",
  operate: "plugin.ai-itrade.enterprise.operate",
  export: "plugin.ai-itrade.enterprise.export",
} as const;
const events = {
  create: "operate", list: "view", read: "view", update: "operate",
  versions: "view", export: "export", download: "export",
} as const;
const childEvents = {
  "business-question": { refresh: "operate", settle: "operate" },
  "marketing-task": {
    "generation-request": "operate", "generation-refresh": "operate", "generation-settle": "operate",
    "generation-list": "view", "generation-read": "view", "result-update": "operate", "result-export": "export",
    "plan-sources": "view", "plan-list": "view", "plan-read": "view", "plan-export": "export",
    "plan-submit": "operate", "plan-refresh": "operate", "plan-settle": "operate", "plan-version-save": "operate",
    "campaign-create": "operate", "campaign-ensure": "operate", "campaign-list": "view", "campaign-read": "view", "campaign-update": "operate", "campaign-versions": "view",
    "campaign-review-submit": "operate", "campaign-review-list": "view", "campaign-review-read": "view", "campaign-review-decide": "operate",
    "campaign-publication-publish": "operate", "campaign-publication-direct-publish": "operate", "campaign-publication-list": "view", "campaign-publication-read": "view", "campaign-publication-withdraw": "operate",
    "lead-create": "operate", "lead-list": "view", "lead-read": "view", "lead-update": "operate", "lead-export": "export",
    "handover-read": "view", "handover-members": "view", "handover-confirm": "operate",
    "communication-settings": "view",
    "channel-connections": "view", "channel-connections-save": "operate",
    "website-submit": "operate", "website-run": "view",
    "collaboration-read": "view", "collaboration-members": "view", "collaboration-assign": "operate", "collaboration-revoke": "operate",
  },
  "trade-document": {
    delete: "operate",
    "pdf-preview": "view", "pdf-list": "view", "pdf-read": "view", "pdf-source": "view",
    "pdf-evidence-read": "view", "pdf-evidence-export": "export",
    "collaboration-read": "view", "collaboration-members": "view", "collaboration-assign": "operate", "collaboration-revoke": "operate",
    "report-create": "operate", "report-list": "view", "report-read": "view", "report-export": "export",
    "recognition-request": "operate", "recognition-refresh": "operate", "recognition-settle": "operate",
    "recognition-review": "operate", "recognition-list": "view", "recognition-read": "view",
    "analysis-request": "operate", "analysis-refresh": "operate", "analysis-settle": "operate", "analysis-review": "operate",
    "analysis-list": "view", "analysis-read": "view", "analysis-reviews": "view", "analysis-review-read": "view",
    "overview-read": "view", "overview-details": "view",
  },
  "enterprise-knowledge": {
    list: "view", read: "view", query: "view", source: "view", "question-list": "view", "question-read": "view", citation: "view",
    create: "operate", import: "operate", update: "operate", "question-submit": "operate", "question-refresh": "operate", "question-settle": "operate",
    versions: "view", "version-read": "view", "news-view": "view", "news-operate": "operate", "news-export": "export",
    "sharing-sources": "view", "sharing-apply": "operate", "sharing-mine": "view", "sharing-review": "operate",
    "sharing-read": "view", "sharing-decision": "operate", "sharing-publish": "operate", "sharing-withdraw": "operate",
    "sharing-published": "view", "sharing-query": "view", "sharing-source": "view",
    "shared-view": "view", "shared-operate": "operate", "shared-export": "export",
    "pdf-list": "view", "pdf-read": "view", "pdf-source": "view", "pdf-import": "operate",
    "index-sources": "view", "index-build": "operate", "index-list": "view", "index-read": "view",
    "index-chunks": "view", "index-search": "view", "index-source": "view",
    "indexed-question-view": "view", "indexed-question-operate": "operate",
    "governance-view": "view", "governance-operate": "operate", "governance-export": "export",
  },
} as const;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
type Enterprise = { id: string; project_id: string; workspace_id: string; status: string; synthetic: boolean };
type RecordScope = { id: string; project_id: string; enterprise_id: string; kind: string; status: string; owner_member_id: string };
type Home = { home_enterprise_id: string };

function deny(): never { throw new ForbiddenException("Enterprise access denied"); }
function unavailable(): ServiceUnavailableException { return new ServiceUnavailableException("Business access unavailable"); }
function role(code: string): EnterpriseRole {
  if (code === "ai-itrade-admin") return "admin";
  if (code === "ai-itrade-operator") return "operator";
  if (code === "ai-itrade-user") return "user";
  return deny();
}
function validId(value: unknown): value is string { return typeof value === "string" && ID.test(value); }
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function selectionFor(action: BusinessAction, input: BusinessSelection): BusinessSelection {
  if (!object(input) || !Object.hasOwn(permission, action) || !validId(input.enterpriseId)
    || (input.recordId !== undefined && !validId(input.recordId))
    || (input.campaignId !== undefined && !validId(input.campaignId))
    || (input.leadId !== undefined && !validId(input.leadId))
    || (input.create !== undefined && typeof input.create !== "boolean")
    || !["marketing-task", "trade-document", "business-question", "enterprise-knowledge"].includes(input.kind) || typeof input.event !== "string") {
    throw new BadRequestException("Invalid business selection");
  }
  const prefix = input.kind;
  const suffix = input.event.slice(prefix.length + 1);
  const children: Readonly<Record<string, BusinessAction>> = childEvents[prefix];
  // The knowledge owner retains document IDs and author ACLs. Admission supplies
  // a trusted enterprise/workspace/member transaction, never a fake ScopedRecord.
  if (prefix === "enterprise-knowledge") {
    if (!input.event.startsWith(prefix + ".") || !Object.hasOwn(children, suffix) || children[suffix] !== action
      || input.recordId !== undefined || input.campaignId !== undefined || input.leadId !== undefined || input.create !== undefined) {
      throw new BadRequestException("Invalid knowledge event");
    }
    return Object.freeze({ enterpriseId: input.enterpriseId, kind: input.kind, event: input.event });
  }
  const eventAction = Object.hasOwn(events, suffix) ? events[suffix as keyof typeof events] : Object.hasOwn(children, suffix) ? children[suffix] : undefined;
  const campaignItem = input.kind === "marketing-task" && (["campaign-read", "campaign-update", "campaign-versions", "lead-create",
    "campaign-review-submit", "campaign-review-read", "campaign-review-decide", "campaign-publication-publish", "campaign-publication-direct-publish", "campaign-publication-read", "campaign-publication-withdraw"].includes(suffix)
    || ["lead-list", "lead-export"].includes(suffix) && input.campaignId !== undefined);
  const leadItem = input.kind === "marketing-task" && ["lead-read", "lead-update"].includes(suffix);
  const collection = suffix === "list" || (input.kind === "marketing-task" && ["campaign-list", "campaign-review-list", "campaign-publication-list", "lead-list", "lead-export", "communication-settings", "channel-connections", "channel-connections-save", "website-submit", "website-run"].includes(suffix))
    || (input.kind === "trade-document" && ["overview-read", "overview-details", "pdf-preview", "pdf-list", "pdf-read", "pdf-source"].includes(suffix));
  if (!input.event.startsWith(prefix + ".") || eventAction === undefined
    || (input.kind === "business-question" && !["create", "list", "read", "export", "refresh", "settle"].includes(suffix))
    || (input.kind === "marketing-task" && suffix === "download") || (input.kind === "trade-document" && suffix === "export")
    || eventAction !== action
    || (leadItem ? input.leadId === undefined || input.campaignId !== undefined || input.recordId !== undefined || input.create === true
      : input.leadId !== undefined || (campaignItem ? input.campaignId === undefined || input.recordId !== undefined || input.create === true
      : input.campaignId !== undefined || (suffix === "create" ? input.create !== true || input.recordId !== undefined
        : input.create === true || (collection ? input.recordId !== undefined : input.recordId === undefined))))) {
    throw new BadRequestException("Invalid business event");
  }
  // Snapshot only the frozen vocabulary; ignore any caller-supplied actor/owner/workspace/body.
  return Object.freeze({ enterpriseId: input.enterpriseId, kind: input.kind, event: input.event,
    ...(input.campaignId === undefined ? {} : { campaignId: input.campaignId }),
    ...(input.leadId === undefined ? {} : { leadId: input.leadId }),
    ...(input.recordId === undefined ? {} : { recordId: input.recordId }), ...(input.create === true ? { create: true } : {}) });
}

/** Business adapter over the existing identity, workspace, lifecycle and 124 policy owners. */
@Injectable()
export class ITradeBusinessAccessService implements BusinessAccessPort {
  // The composition root supplies these original owners (or lazy forwarding references to them).
  // A factory keeps config-only hosts from eagerly constructing the email-auth module and its secrets.
  constructor(private readonly prisma: Pick<PrismaService, "$transaction" | "auditLog">,
    private readonly auth: Pick<ClientAuthService, "assertSessionInTransaction">,
    private readonly workspaces: Pick<WorkspaceContextService, "assertWritePermissionInTransaction">,
    private readonly plugins: Pick<PluginRuntimeAccessService, "projectId" | "assertEnabledInTransaction">) {}

  /** Complete the same AuditLog owner for guard/DTO failures that precede a business transaction. */
  async auditEntryRejection(request: ClientRequest, descriptor: ITradeEntryAudit) {
    const input = request as ClientRequest & { body?: Record<string, unknown>; query?: Record<string, unknown>; params?: Record<string, unknown> };
    const enterpriseId = input.body?.enterpriseId ?? input.query?.enterpriseId;
    const recordId = input.params?.recordId ?? (/^trade-document\.pdf-evidence-(read|export)$/.test(descriptor.event)
      ? input.query?.recordId : descriptor.event === "marketing-task.campaign-ensure" ? input.body?.taskId
        : descriptor.event === "trade-document.delete" || /^trade-document\.(recognition|analysis)-/.test(descriptor.event) || descriptor.kind === "business-question" ? input.params?.id : undefined);
    let chosen: BusinessSelection | undefined;
    try { chosen = selectionFor(descriptor.action, { enterpriseId: enterpriseId as string, recordId: recordId as string,
      ...((input.params?.campaignId ?? input.body?.campaignId ?? input.query?.campaignId) === undefined ? {} : { campaignId: (input.params?.campaignId ?? input.body?.campaignId ?? input.query?.campaignId) as string }),
      ...(["marketing-task.lead-read", "marketing-task.lead-update"].includes(descriptor.event) ? { leadId: input.params?.id as string } : {}), kind: descriptor.kind, event: descriptor.event }); }
    catch { /* Invalid selections are never promoted into trusted scope metadata. */ }
    const data = this.auditData(request, chosen, "failed", request.client?.id, undefined, chosen?.recordId);
    await this.prisma.auditLog.create({ data: { ...data, action: descriptor.event,
      method: request.method ?? data.method, resourceType: descriptor.kind } });
    markFailureAudited(request);
  }

  async run<T>(request: ClientRequest, action: BusinessAction, input: BusinessSelection,
    operation: (scope: BusinessScope) => Promise<T>): Promise<T> {
    let selection: BusinessSelection | undefined;
    let identity: ClientClaims | undefined;
    let auditScope: Pick<BusinessScope, "workspaceId" | "projectId" | "memberId"> | undefined;
    let trustedResourceId: string | undefined;
    try {
      const claims = request.clientClaims;
      if (!request.client || !claims || !validId(claims.sub) || claims.sub !== request.client.id
        || !validId(claims.sessionId) || !Number.isSafeInteger(claims.tokenVersion) || claims.tokenVersion < 0) {
        throw new UnauthorizedException("Invalid client session");
      }
      identity = Object.freeze({ sub: claims.sub, sessionId: claims.sessionId, tokenVersion: claims.tokenVersion });
      selection = selectionFor(action, input);
      if (typeof operation !== "function") throw unavailable();
      const chosen = selection, actor = identity;
      return await this.prisma.$transaction(async tx => {
        const scope = await this.authorize(tx, actor, action, chosen, (resolved, parent) => {
          auditScope = resolved; trustedResourceId = parent;
        });
        auditScope = scope;
        const result = await operation(Object.freeze(scope));
        // Recheck after actual work, under the same locks and transaction. No bytes leave run before commit.
        const archived = chosen.kind === "trade-document" && chosen.event === "trade-document.delete";
        const current = await this.authorize(tx, actor, action, chosen, undefined, archived ? "archived" : "active");
        if (current.projectId !== scope.projectId || current.workspaceId !== scope.workspaceId
          || current.enterpriseId !== scope.enterpriseId || current.role !== scope.role
          || current.recordVisibility !== scope.recordVisibility || current.synthetic !== scope.synthetic || current.recordId !== scope.recordId
          || current.assignAuthorized !== scope.assignAuthorized) deny();
        let resourceId = scope.recordId ?? chosen.recordId;
        if (chosen.create) {
          if (!object(result) || !validId(result.id)) throw unavailable();
          resourceId = result.id;
          const record = await this.record(tx, scope, chosen.kind, resourceId, true);
          if (record.owner_member_id !== actor.sub) deny();
          await this.authorize(tx, actor, action, { ...chosen, create: false, recordId: resourceId });
        }
        await tx.auditLog.create({ data: this.auditData(request, chosen, "success", actor.sub, scope, resourceId) });
        // Session expiry is clock-based; check once more after the audit write before returning.
        await this.auth.assertSessionInTransaction(tx, actor);
        await this.assertVerifiedEmail(tx, actor.sub);
        return result;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 5000, timeout: 10000 });
    } catch (error) {
      const safeError = this.safeError(error);
      try {
        // This executes only after $transaction has rolled back; never retain exception/body/token data.
        await this.prisma.auditLog.create({ data: {
          ...this.auditData(request, selection, "failed", identity?.sub, auditScope, trustedResourceId),
          errorMessage: "Business request failed (" + safeError.getStatus() + ")",
        } });
        markFailureAudited(request);
      } catch { throw unavailable(); }
      throw safeError;
    }
  }

  private safeError(error: unknown): HttpException {
    if (error instanceof UnauthorizedException) return new UnauthorizedException("Invalid client session");
    if (error instanceof ForbiddenException) return new ForbiddenException("Enterprise access denied");
    if (error instanceof NotFoundException) return new NotFoundException({ code: "FILE_UNAVAILABLE" });
    if (error instanceof HttpException && [400, 409, 410, 422].includes(error.getStatus())) return error;
    return unavailable();
  }

  private auditData(request: ClientRequest, selection: BusinessSelection | undefined, status: "success" | "failed",
    memberId?: string, scope?: Pick<BusinessScope, "workspaceId" | "projectId" | "memberId">, resourceId?: string): Prisma.AuditLogCreateInput {
    return {
      module: "ai-itrade-business", action: selection?.event ?? "business.rejected", status,
      userId: memberId, workspaceId: scope?.workspaceId,
      method: selection && ["create", "generation-request", "generation-refresh", "generation-settle", "report-create",
        "recognition-request", "recognition-refresh", "recognition-settle", "recognition-review", "campaign-create",
        "analysis-request", "analysis-refresh", "analysis-settle", "analysis-review", "refresh", "settle",
        "campaign-review-submit", "campaign-review-decide", "campaign-publication-publish", "campaign-publication-direct-publish", "campaign-publication-withdraw", "campaign-ensure", "lead-create", "handover-confirm", "import", "question-submit", "query",
        "news-operate", "shared-operate", "pdf-import", "index-build", "plan-submit", "plan-refresh", "plan-settle", "plan-version-save",
        "sharing-apply", "sharing-decision", "sharing-publish", "sharing-withdraw", "sharing-query", "governance-operate", "website-submit"].some(verb => selection.event.endsWith("." + verb)) ? "POST"
        : selection?.event.endsWith(".collaboration-assign") || selection?.event === "marketing-task.channel-connections-save" ? "PUT"
          : selection?.event.endsWith(".collaboration-revoke") || selection?.event === "trade-document.delete" ? "DELETE"
            : selection && ["update", "result-update", "campaign-update", "lead-update"].some(verb => selection.event.endsWith("." + verb)) ? "PATCH" : "GET",
      path: "/api/client/plugins/ai-itrade/business",
      resourceType: selection?.kind ?? "business", resourceId: resourceId ??
        (status === "failed" && selection?.event === "marketing-task.campaign-create" && !scope ? undefined : selection?.recordId),
      requestSummary: {
        correlationId: typeof request.correlationId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(request.correlationId)
          ? request.correlationId : null,
        ...(selection ? { enterpriseId: selection.enterpriseId } : {}),
        ...(selection?.campaignId ? { campaignId: selection.campaignId } : {}),
        ...(selection?.leadId ? { leadId: selection.leadId } : {}),
        ...(scope ? { projectId: scope.projectId } : {}),
      },
    };
  }

  private async authorize(tx: Prisma.TransactionClient, identity: ClientClaims, action: BusinessAction,
    selection: BusinessSelection, onParent?: (scope: BusinessScope, recordId: string) => void, recordStatus: "active" | "archived" = "active"): Promise<BusinessScope> {
    try { return await this.resolveScope(tx, identity, action, selection, onParent, recordStatus); }
    catch (error) {
      // A revoked session still yields 401 when business affiliation/grants were also removed.
      if (error instanceof ForbiddenException) await this.auth.assertSessionInTransaction(tx, identity);
      throw error;
    }
  }

  private async resolveScope(tx: Prisma.TransactionClient, identity: ClientClaims, action: BusinessAction,
    selection: BusinessSelection, onParent?: (scope: BusinessScope, recordId: string) => void, recordStatus: "active" | "archived" = "active"): Promise<BusinessScope> {
    const projectId = await this.plugins.projectId(tx);
    await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
    // Same AI lifecycle -> membership order as the original generic knowledge writer.
    // Also fences empty shared lists/refusals, which may never read a source body.
    if (selection.kind === "enterprise-knowledge") await this.plugins.assertEnabledInTransaction(tx, projectId, "aij-ai");
    const projects = await tx.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM public.project_profile p JOIN public.organization_profile o ON o.id=p.organization_id
      WHERE p.id=${projectId} AND p.status='active' AND p.deleted_at IS NULL
        AND o.status='active' AND o.deleted_at IS NULL FOR SHARE OF p,o`;
    const installations = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.plugin_installation WHERE project_id=${projectId} AND plugin_code='ai-itrade'
        AND status='enabled' FOR SHARE`;
    if (projects.length !== 1 || installations.length !== 1) throw unavailable();
    const homes = await tx.$queryRaw<Home[]>`
      SELECT home_enterprise_id FROM public.ai_itrade_member_home
      WHERE project_id=${projectId} AND member_id=${identity.sub} FOR SHARE`;
    if (homes.length !== 1) deny();
    const homeId = homes[0].home_enterprise_id;
    const enterprises = await tx.$queryRaw<Enterprise[]>`
      SELECT id,project_id,workspace_id,status,synthetic FROM public.ai_itrade_enterprise
      WHERE project_id=${projectId} AND (id=${homeId} OR id=${selection.enterpriseId}) ORDER BY id FOR SHARE`;
    const home = enterprises.find(row => row.id === homeId && row.status === "active");
    const target = enterprises.find(row => row.id === selection.enterpriseId && row.status === "active");
    if (!home || !target) deny();
    // Same lifecycle -> membership advisory -> identity/role/grant -> business row order as existing owners.
    // Lock both workspaces in a stable order, even when admin selects another explicitly granted enterprise.
    const workspaces = [...new Set([home.workspace_id, target.workspace_id])].sort();
    for (const workspaceId of workspaces) {
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, workspaceId, permission.view);
      if (workspaceId === target.workspace_id && action !== "view") {
        await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, workspaceId, permission[action]);
      }
    }
    // Review is an explicit conjunction over the original RBAC owner. Neither
    // administrator/operate nor another enterprise's review grant implies it.
    if (selection.event === "marketing-task.campaign-review-decide") {
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "plugin.ai-itrade.campaign.review");
    }
    if (selection.event === "marketing-task.campaign-publication-direct-publish") {
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "plugin.ai-itrade.campaign.publish");
    }
    const handover = selection.kind === "marketing-task" && ["handover-read", "handover-members", "handover-confirm"].some(suffix => selection.event === "marketing-task." + suffix);
    let assignAuthorized: boolean | undefined;
    if (handover) {
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, permission.operate);
      try {
        await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "plugin.ai-itrade.marketing.assign");
        assignAuthorized = true;
      } catch (error) {
        if (!(error instanceof ForbiddenException)) throw error;
        assignAuthorized = false;
      }
    }
    const collaboration = ["marketing-task", "trade-document"].some(kind => selection.event.startsWith(kind + ".collaboration-"));
    if (collaboration) {
      // Reading the delegation UI also needs explicit maintenance authority;
      // enterprise view or an assignment never grants the right to re-delegate.
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, permission.operate);
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id,
        selection.kind === "trade-document" ? "plugin.ai-itrade.trade-document.assign" : "plugin.ai-itrade.marketing.assign");
    }
    if (selection.kind === "enterprise-knowledge") {
      const verb = selection.event.slice("enterprise-knowledge.".length);
      const management = ["governance-view", "governance-operate", "governance-export", "list", "read", "create", "import", "update", "versions", "version-read",
        "pdf-list", "pdf-read", "pdf-source", "pdf-import", "sharing-sources", "sharing-apply", "sharing-mine", "sharing-publish", "sharing-withdraw"].includes(verb);
      // The source authority resolves own manage OR independent operate+review+query for a request detail.
      // It rechecks the exact immutable binding under this same transaction; no role-name shortcut.
      if (verb !== "sharing-read") await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id,
        management ? "workspace.knowledge.manage" : "workspace.knowledge.query");
      if (["enterprise-knowledge.indexed-question-operate", "enterprise-knowledge.question-submit", "enterprise-knowledge.question-refresh", "enterprise-knowledge.question-settle", "enterprise-knowledge.news-operate", "enterprise-knowledge.shared-operate"].includes(selection.event)) {
        await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "workspace.ai.execute");
        await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "workspace.ai.read");
      }
    }
    // Recognition refresh is an active model operation, even when its Run already exists.
    // Reuse the original grant owner both before work and again before committing results.
    if (["trade-document.recognition-request", "trade-document.recognition-refresh", "trade-document.recognition-settle",
      "trade-document.analysis-request", "trade-document.analysis-refresh", "trade-document.analysis-settle",
      "business-question.create", "business-question.refresh", "business-question.settle",
      "marketing-task.plan-submit", "marketing-task.plan-refresh", "marketing-task.plan-settle", "marketing-task.website-submit"].includes(selection.event)) {
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "workspace.ai.execute");
      await this.workspaces.assertWritePermissionInTransaction(tx, identity.sub, target.workspace_id, "workspace.ai.read");
    }
    await this.auth.assertSessionInTransaction(tx, identity);
    await this.assertVerifiedEmail(tx, identity.sub);
    const session = await tx.clientAuthSession.findUnique({ where: { id: identity.sessionId }, select: { issuedAt: true, expiresAt: true } });
    if (!session) throw new UnauthorizedException("Invalid client session");
    const homeMember = await this.member(tx, identity.sub, home.workspace_id);
    if (target.workspace_id !== home.workspace_id) await this.member(tx, identity.sub, target.workspace_id);
    const memberRole = role(homeMember.role.code);
    if (collaboration && memberRole === "user") deny();
    const scope: BusinessScope = { tx, projectId, enterpriseId: target.id, workspaceId: target.workspace_id,
      memberId: identity.sub, role: memberRole, recordVisibility: memberRole === "user" ? "own-or-assigned" : "enterprise",
      synthetic: target.synthetic, ...(handover ? { assignAuthorized } : {}) };
    if (selection.campaignId !== undefined) {
      // Only a parent ID is read before its original ACL; bindings cannot change or disappear.
      const parents = await tx.$queryRaw<{ recordId: string }[]>`SELECT source_record_id AS "recordId" FROM public.ai_itrade_campaign
        WHERE id=${selection.campaignId} AND project_id=${projectId} AND enterprise_id=${target.id} AND status='draft'`;
      if (parents.length !== 1 || !validId(parents[0].recordId)) throw new NotFoundException();
      scope.recordId = parents[0].recordId;
      onParent?.(scope, scope.recordId);
      selection = { ...selection, recordId: scope.recordId };
    }
    if (selection.leadId !== undefined) {
      const parents = await tx.$queryRaw<{ recordId: string }[]>`SELECT l.source_record_id AS "recordId"
        FROM public.ai_itrade_lead l JOIN public.ai_itrade_campaign p ON p.id=l.campaign_id
          AND p.project_id=l.project_id AND p.enterprise_id=l.enterprise_id AND p.status='draft'
          AND p.source_record_id=l.source_record_id
        WHERE l.id=${selection.leadId} AND l.project_id=${projectId} AND l.enterprise_id=${target.id} AND l.workspace_id=${target.workspace_id}`;
      if (parents.length !== 1 || !validId(parents[0].recordId)) throw new NotFoundException();
      scope.recordId = parents[0].recordId;
      onParent?.(scope, scope.recordId);
      selection = { ...selection, recordId: scope.recordId };
    }
    const interval = { active: true, validFrom: session.issuedAt.getTime(), expiresAt: session.expiresAt.getTime() };
    const facts: ServerVerifiedEnterpriseContext = {
      projectId, session: { ...interval, subjectId: identity.sub, projectId, role: memberRole },
      membership: { ...interval, subjectId: identity.sub, projectId, enterpriseId: home.id },
      enterprises: enterprises.map(row => ({ ...interval, enterpriseId: row.id, projectId: row.project_id, active: row.status === "active" })),
      // Each listed action was just checked by the original workspace permission owner, under its locks.
      grants: [{ ...interval, subjectId: identity.sub, projectId, enterpriseId: target.id, actions: [action] }],
    };
    let recordFact: ServerVerifiedEnterpriseContext["record"];
    if (selection.recordId !== undefined) {
      const record = await this.record(tx, scope, selection.kind, selection.recordId, action === "operate", recordStatus);
      if (collaboration || handover || selection.event === "marketing-task.campaign-ensure") scope.recordId = record.id;
      const assignments = await tx.$queryRaw<{ member_id: string }[]>`
        SELECT member_id FROM public.ai_itrade_record_assignment WHERE record_id=${record.id}
          AND project_id=${projectId} AND enterprise_id=${target.id} AND member_id=${identity.sub} FOR SHARE`;
      recordFact = { recordId: record.id, projectId: record.project_id, enterpriseId: record.enterprise_id,
        ownerSubjectId: record.owner_member_id, assigneeSubjectIds: assignments.map(row => row.member_id) };
      if (selection.event === "marketing-task.campaign-create") onParent?.(scope, record.id);
    }
    const decision = evaluateEnterpriseScope({ ...facts, ...(recordFact ? { record: recordFact } : {}) }, { projectId, enterpriseId: target.id, action,
      ...(selection.recordId === undefined ? {} : { recordId: selection.recordId }) }, Date.now());
    if (!decision.allowed) {
      // 124 deliberately requires a real record for user record access. Collection admission grants
      // only a SQL visibility contract; create admission is conditional on a real self-owned row after work.
      const admission = selection.recordId === undefined && memberRole === "user"
        && decision.reason === "RECORD_SCOPE_REQUIRED" && (action === "view" || (action === "export" && selection.event === "enterprise-knowledge.governance-export") || (action === "operate" &&
          (selection.create === true || selection.kind === "enterprise-knowledge")));
      if (!admission) deny();
    }
    return scope;
  }

  private async member(tx: Prisma.TransactionClient, memberId: string, workspaceId: string) {
    const member = await tx.clientWorkspaceMembership.findFirst({ where: {
      memberId, workspaceId, status: "active", disabledAt: null, removedAt: null, deletedAt: null,
      workspace: { is: { status: "active", deletedAt: null } }, role: { is: { status: "active", deletedAt: null } },
    }, select: { role: { select: { code: true } } } });
    if (!member) deny();
    role(member.role.code);
    return member;
  }

  private async assertVerifiedEmail(tx: Prisma.TransactionClient, memberId: string): Promise<void> {
    // The original session owner already holds the MemberUser row's FOR SHARE lock through commit.
    // This is an email-business prerequisite over that original row, not an auth-method/session copy.
    const member = await tx.memberUser.findFirst({ where: { id: memberId, emailVerifiedAt: { not: null } }, select: { id: true } });
    if (!member) deny();
  }

  private async record(tx: Prisma.TransactionClient, scope: BusinessScope, kind: BusinessSelection["kind"], id: string, write: boolean, recordStatus: "active" | "archived" = "active") {
    const rows = await tx.$queryRaw<RecordScope[]>(Prisma.sql`
      SELECT id,project_id,enterprise_id,kind,status,owner_member_id FROM public.ai_itrade_scoped_record
      WHERE id=${id} AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId}
        AND kind=${kind} AND ${recordStatus === "archived" ? Prisma.sql`status='archived'` : Prisma.sql`status='active'`} ${write ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}`);
    if (rows.length !== 1) deny();
    return rows[0];
  }
}
