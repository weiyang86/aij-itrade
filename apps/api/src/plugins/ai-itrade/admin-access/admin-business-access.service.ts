import { randomUUID } from "node:crypto";
import type { PermissionsService } from "../../../rbac/permissions.service";
import { BUSINESS_AUDIT_PERMISSION, PLATFORM_AUDIT_PERMISSION } from "../enterprise-business-audit/contracts";
import { BUSINESS_AUDIT_EXPORT_PERMISSION } from "../enterprise-audit-export/contracts";
import { BadRequestException, ForbiddenException, HttpException, Injectable, NotFoundException,
  ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AdminRequest, AdminSessionClaims } from "../../../auth/auth.types";
import type { AdminWorkspaceAccessService } from "../../../client-workspaces/admin-workspace-access.service";
import type { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import type { PrismaService } from "../../../prisma/prisma.service";
import { markFailureAudited } from "../entry-audit";
import type { AdminEntryAudit } from "../admin-entry-audit";
import { ITRADE_ADMIN_ACTIONS, ITRADE_ADMIN_PERMISSIONS } from "./types";
import type { ITradeAdminBusinessAccessPort, ITradeAdminDirectory, ITradeAdminPermission,
  ITradeAdminScope, ITradeAdminSelection } from "./types";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
type Enterprise = { id: string; project_id: string; workspace_id: string; name: string; synthetic: boolean };
type Choice = Readonly<ITradeAdminSelection & { permission: ITradeAdminPermission }>;
const validId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const unavailable = () => new ServiceUnavailableException("Admin business access unavailable");
const permissionFor = (value: unknown): ITradeAdminPermission => {
  if (!Object.values(ITRADE_ADMIN_PERMISSIONS).some(permission => value === permission)) {
    throw new BadRequestException("Invalid admin business permission");
  }
  return value as ITradeAdminPermission;
};
function selectionFor(input: ITradeAdminSelection): Choice {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(key => !["enterpriseId", "permission", "action", "recordId"].includes(key))
    || !validId(input.enterpriseId) || (input.recordId !== undefined && !validId(input.recordId))
    || !ITRADE_ADMIN_ACTIONS.some(action => action === input.action) || input.action === "directory"
    || (["list", "audit-export"].includes(input.action) ? input.recordId !== undefined : input.recordId === undefined)) {
    throw new BadRequestException("Invalid admin business selection");
  }
  return Object.freeze({ enterpriseId: input.enterpriseId, permission: permissionFor(input.permission), action: input.action,
    ...(input.recordId === undefined ? {} : { recordId: input.recordId }) });
}
function sessionFor(request: AdminRequest): AdminSessionClaims {
  const claims = request.adminSession;
  if (!claims || !validId(claims.sub) || request.user?.id !== claims.sub || !validId(claims.sessionId)
    || !Number.isSafeInteger(claims.tokenVersion) || claims.tokenVersion < 0
    || (claims.transport !== "cookie" && claims.transport !== "bearer")) {
    throw new UnauthorizedException("Invalid administrator session");
  }
  return Object.freeze({ sub: claims.sub, sessionId: claims.sessionId, tokenVersion: claims.tokenVersion, transport: claims.transport });
}

/** iTrade-only projection adapter. Session, RBAC, namespace and workspace access remain owned by
 * Foundation AdminWorkspaceAccessService. SuperAdmin may read all active organization enterprises
 * in the current project; other administrators still require explicit AdminWorkspaceGrant rows.
 * The composition root supplies the original owners; this file registers no routes or grants.
 */
@Injectable()
export class ITradeAdminBusinessAccess implements ITradeAdminBusinessAccessPort {
  constructor(private readonly prisma: Pick<PrismaService, "auditLog">,
    private readonly access: Pick<AdminWorkspaceAccessService, "run" | "scope" | "assertInTransaction" | "assertOrganizationWorkspacesInTransaction">,
    private readonly plugins: Pick<PluginRuntimeAccessService, "assertEnabledInTransaction">,
    private readonly auditPermissions?: Pick<PermissionsService, "authorizeInTransaction">) {}

  private async assertAuditPermissions(tx: Prisma.TransactionClient, actor: string, enabled: boolean, exporting = false) {
    if (!enabled) return;
    if (!this.auditPermissions) throw unavailable();
    await this.auditPermissions.authorizeInTransaction(tx, actor, [PLATFORM_AUDIT_PERMISSION, BUSINESS_AUDIT_PERMISSION,
      ...(exporting ? [BUSINESS_AUDIT_EXPORT_PERMISSION] : [])]);
  }

  /** Guard/DTO failures use the same original AuditLog owner and the server route descriptor. */
  async auditEntryRejection(request: AdminRequest, descriptor: AdminEntryAudit): Promise<void> {
    const input = request as AdminRequest & { params?: Record<string, unknown>; query?: Record<string, unknown> };
    const actor = request.user?.id === request.adminSession?.sub && validId(request.user?.id) ? request.user.id : undefined;
    const correlationId = validId(request.correlationId) ? request.correlationId : randomUUID();
    const enterpriseId = validId(input.query?.enterpriseId) ? input.query.enterpriseId : undefined;
    const recordId = validId(input.params?.recordId) ? input.params.recordId : undefined;
    await this.prisma.auditLog.create({ data: { ...this.auditData(correlationId, "failed", actor,
      { permission: descriptor.permission, action: descriptor.action, enterpriseId, recordId }), errorMessage: "Admin business entry rejected" } });
    markFailureAudited(request);
  }

  async run<T>(request: AdminRequest, input: ITradeAdminSelection,
    operation: (scope: ITradeAdminScope) => Promise<T>): Promise<T> {
    return this.runProtected(request, input, operation, false);
  }
  /** Only the root audit adapter selects this fixed policy, never an HTTP permission array. */
  runBusinessAudit<T>(request: AdminRequest, input: ITradeAdminSelection,
    operation: (scope: ITradeAdminScope) => Promise<T>): Promise<T> {
    return this.runProtected(request, input, operation, true);
  }
  runBusinessAuditExport<T>(request: AdminRequest, input: ITradeAdminSelection,
    operation: (scope: ITradeAdminScope) => Promise<T>): Promise<T> {
    return this.runProtected(request, input, operation, true, true);
  }
  private async runProtected<T>(request: AdminRequest, input: ITradeAdminSelection,
    operation: (scope: ITradeAdminScope) => Promise<T>, businessAudit: boolean, exporting = false): Promise<T> {
    let claims: AdminSessionClaims | undefined, selection: Choice | undefined, scope: ITradeAdminScope | undefined;
    let exportConflict: HttpException | undefined;
    const correlationId = validId(request.correlationId) ? request.correlationId : randomUUID();
    try {
      claims = sessionFor(request);
      selection = selectionFor(input);
      if ((selection.action === "audit-export") !== exporting) throw new BadRequestException("Invalid export policy");
      if (typeof operation !== "function") throw unavailable();
      const actor = claims, chosen = selection;
      // Null starts only the original protected transaction, never a business scope. Resolve the
      // enterprise from its trusted project, then require its real Workspace grant before callback.
      return await this.access.run(actor, null, false, async (tx, context) => {
        await this.assertAuditPermissions(tx, actor.sub, businessAudit, exporting);
        await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
        const enterprise = await this.enterprise(tx, context.projectId, chosen.enterpriseId);
        scope = Object.freeze({ tx, projectId: context.projectId, workspaceId: enterprise.workspace_id,
          enterpriseId: enterprise.id, actorSysUserId: actor.sub, correlationId });
        await this.assertScope(scope, actor, chosen, businessAudit, exporting);
        let result: T;
        try { result = await operation(scope); }
        catch (error) {
          // Original management database wrapper sanitizes unknown statuses to 503. Preserve only
          // this fixed export slice's intentional bounded-result conflict AFTER original rollback.
          if (exporting && error instanceof HttpException && [409, 422].includes(error.getStatus())) exportConflict = error;
          throw error;
        }
        await this.assertScope(scope, actor, chosen, businessAudit, exporting);
        await tx.auditLog.create({ data: this.auditData(correlationId, "success", actor.sub, chosen, scope) });
        await this.assertScope(scope, actor, chosen, businessAudit, exporting);
        // Original run performs its final clock-based session check after this callback and audit.
        return result;
      }, [chosen.permission]);
    } catch (error) {
      return this.reject(request, exportConflict ?? error, correlationId, claims?.sub, selection, scope);
    }
  }

  async directory(request: AdminRequest, permission: string): Promise<ITradeAdminDirectory> {
    return this.directoryProtected(request, permission, false);
  }
  directoryBusinessAudit(request: AdminRequest, permission: string): Promise<ITradeAdminDirectory> {
    return this.directoryProtected(request, permission, true);
  }
  directoryBusinessAuditExport(request: AdminRequest, permission: string): Promise<ITradeAdminDirectory> {
    return this.directoryProtected(request, permission, true, true);
  }
  private async directoryProtected(request: AdminRequest, permission: string, businessAudit: boolean, exporting = false): Promise<ITradeAdminDirectory> {
    let claims: AdminSessionClaims | undefined, selectedPermission: ITradeAdminPermission | undefined;
    const correlationId = validId(request.correlationId) ? request.correlationId : randomUUID();
    try {
      claims = sessionFor(request);
      selectedPermission = permissionFor(permission);
      const actor = claims, required = selectedPermission;
      return await this.access.run(actor, null, false, async (tx, context) => {
        await this.assertAuditPermissions(tx, actor.sub, businessAudit, exporting);
        await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
        // SuperAdmin sees every active organization enterprise in the current project.
        // Non-super administrators remain limited to explicit AdminWorkspaceGrant rows.
        const rows = context.isSuperAdmin
          ? await tx.$queryRaw<Enterprise[]>`
              SELECT e.id,e.project_id,e.workspace_id,e.name,e.synthetic FROM public.ai_itrade_enterprise e
              JOIN public.client_workspace w ON w.id=e.workspace_id
              WHERE e.project_id=${context.projectId} AND e.status='active'
                AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL
                AND w.personal_owner_member_id IS NULL
              ORDER BY e.workspace_id,e.id FOR SHARE`
          : await (async () => {
            const grants = await tx.adminWorkspaceGrant.findMany({
              where: this.access.scope(actor.sub, context.projectId), select: { workspaceId: true },
            });
            const workspaceIds = [...new Set(grants.map(grant => grant.workspaceId))].sort();
            return workspaceIds.length ? await tx.$queryRaw<Enterprise[]>(Prisma.sql`
              SELECT id,project_id,workspace_id,name,synthetic FROM public.ai_itrade_enterprise
              WHERE project_id=${context.projectId} AND status='active' AND workspace_id IN (${Prisma.join(workspaceIds)})
              ORDER BY workspace_id,id FOR SHARE`) : [];
          })();
        // SuperAdmin: one bulk Workspace lock + one enterprise-set recheck. Per-row assertScope would
        // exceed access.run's 5s budget around ~150 enterprises (RBAC resolve on every row, twice).
        // Non-super administrators keep the original per-grant assertScope loops unchanged.
        const recheckDirectory = async () => {
          if (context.isSuperAdmin) {
            await this.assertAuditPermissions(tx, actor.sub, businessAudit, exporting);
            await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
            await this.access.assertOrganizationWorkspacesInTransaction(tx, actor, context.projectId,
              [...new Set(rows.map(row => row.workspace_id))].sort(), false, [required]);
            await this.assertDirectoryEnterprises(tx, context.projectId, rows);
            return;
          }
          for (const row of rows) {
            await this.assertScope({ tx, projectId: context.projectId, workspaceId: row.workspace_id,
              enterpriseId: row.id, actorSysUserId: actor.sub, correlationId }, actor,
            { enterpriseId: row.id, permission: required, action: "list" }, businessAudit, exporting);
          }
        };
        await recheckDirectory();
        await tx.auditLog.create({ data: this.auditData(correlationId, "success", actor.sub,
          { permission: required, action: "directory" }, { projectId: context.projectId }) });
        if (context.isSuperAdmin) await recheckDirectory();
        else {
          await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
          await this.access.assertInTransaction(tx, actor, null, false, [required]);
          await this.assertAuditPermissions(tx, actor.sub, businessAudit, exporting);
          await recheckDirectory();
        }
        return { projectId: context.projectId, enterprises: rows.map(row => ({ id: row.id, name: row.name, synthetic: row.synthetic })) };
      }, [required]);
    } catch (error) {
      return this.reject(request, error, correlationId, claims?.sub,
        selectedPermission ? { permission: selectedPermission, action: "directory" } : undefined);
    }
  }

  /** Same original grant owner in a caller-owned transaction; no nested transaction or identity conversion. */
  async assertRecordInTransaction(request: AdminRequest, tx: Prisma.TransactionClient, projectId: string,
    input: ITradeAdminSelection): Promise<void> {
    const actor = sessionFor(request), selection = selectionFor(input);
    const enterprise = await this.enterprise(tx, projectId, selection.enterpriseId);
    await this.assertScope({ tx, projectId, workspaceId: enterprise.workspace_id, enterpriseId: enterprise.id,
      actorSysUserId: actor.sub, correlationId: request.correlationId ?? randomUUID() }, actor, selection);
  }

  private async enterprise(tx: Prisma.TransactionClient, projectId: string, enterpriseId: string): Promise<Enterprise> {
    const rows = await tx.$queryRaw<Enterprise[]>`
      SELECT id,project_id,workspace_id,name,synthetic FROM public.ai_itrade_enterprise
      WHERE project_id=${projectId} AND id=${enterpriseId} AND status='active' FOR SHARE`;
    if (rows.length !== 1) throw new NotFoundException("Enterprise unavailable");
    return rows[0];
  }

  /** Bulk re-read for SuperAdmin directories: confirm the exact id→workspace mapping is still active. */
  private async assertDirectoryEnterprises(tx: Prisma.TransactionClient, projectId: string, expected: Enterprise[]): Promise<void> {
    if (!expected.length) return;
    const ids = [...new Set(expected.map(row => row.id))].sort();
    const rows = await tx.$queryRaw<{ id: string; workspace_id: string }[]>(Prisma.sql`
      SELECT e.id,e.workspace_id FROM public.ai_itrade_enterprise e
      JOIN public.client_workspace w ON w.id=e.workspace_id
      WHERE e.project_id=${projectId} AND e.status='active' AND e.id IN (${Prisma.join(ids)})
        AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL
        AND w.personal_owner_member_id IS NULL
      ORDER BY e.id FOR SHARE`);
    if (rows.length !== ids.length) throw new NotFoundException("Enterprise unavailable");
    const wanted = new Map(expected.map(row => [row.id, row.workspace_id]));
    for (const row of rows) {
      if (wanted.get(row.id) !== row.workspace_id) throw new ForbiddenException("Enterprise access denied");
    }
  }

  private async assertScope(scope: ITradeAdminScope, actor: AdminSessionClaims, selection: Choice, businessAudit = false, exporting = false): Promise<void> {
    await this.assertAuditPermissions(scope.tx, actor.sub, businessAudit, exporting);
    const current = await this.access.assertInTransaction(scope.tx, actor, scope.workspaceId, false, [selection.permission]);
    if (current.projectId !== scope.projectId) throw new ForbiddenException("Enterprise access denied");
    await this.plugins.assertEnabledInTransaction(scope.tx, scope.projectId, "ai-itrade");
    const enterprise = await this.enterprise(scope.tx, scope.projectId, scope.enterpriseId);
    if (enterprise.workspace_id !== scope.workspaceId) throw new ForbiddenException("Enterprise access denied");
    if (selection.recordId !== undefined) {
      if (selection.permission === ITRADE_ADMIN_PERMISSIONS.campaign || selection.permission === ITRADE_ADMIN_PERMISSIONS.lead) {
        // Read existence only: original publication validity takes membership locks before parent locks.
        // Taking a parent SHARE lock here first could deadlock the original mutation lock order.
        const rows = selection.permission === ITRADE_ADMIN_PERMISSIONS.campaign
          ? await scope.tx.$queryRaw<{ id: string }[]>`SELECT c.id FROM public.ai_itrade_campaign c
              JOIN public.ai_itrade_scoped_record r ON r.id=c.source_record_id AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id
              WHERE c.id=${selection.recordId} AND c.project_id=${scope.projectId} AND c.enterprise_id=${scope.enterpriseId}
                AND r.kind='marketing-task' AND r.status='active'`
          : await scope.tx.$queryRaw<{ id: string }[]>`SELECT l.id FROM public.ai_itrade_lead l
              JOIN public.ai_itrade_campaign c ON c.id=l.campaign_id AND c.project_id=l.project_id AND c.enterprise_id=l.enterprise_id
                AND c.source_record_id=l.source_record_id
              JOIN public.ai_itrade_scoped_record r ON r.id=l.source_record_id AND r.project_id=l.project_id AND r.enterprise_id=l.enterprise_id
              WHERE l.id=${selection.recordId} AND l.project_id=${scope.projectId} AND l.enterprise_id=${scope.enterpriseId}
                AND l.workspace_id=${scope.workspaceId} AND r.kind='marketing-task' AND r.status='active'`;
        if (rows.length !== 1) throw new NotFoundException("Record unavailable");
        return;
      }
      const kind = selection.permission === ITRADE_ADMIN_PERMISSIONS.marketing ? "marketing-task" : "trade-document";
      const rows = await scope.tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM public.ai_itrade_scoped_record WHERE id=${selection.recordId}
          AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND kind=${kind} AND status='active' FOR SHARE`;
      if (rows.length !== 1) throw new NotFoundException("Record unavailable");
    }
  }

  private auditData(correlationId: string, status: "success" | "failed", actor?: string,
    selection?: Pick<ITradeAdminSelection, "action" | "permission"> & Partial<Pick<ITradeAdminSelection, "enterpriseId" | "recordId">>,
    scope?: { projectId: string; workspaceId?: string }): Prisma.AuditLogCreateInput {
    return { module: "ai-itrade-admin", action: "ledger." + (selection?.action ?? "rejected"), status,
      userId: actor, workspaceId: scope?.workspaceId, method: "GET", path: "/api/admin/plugins/ai-itrade/ledgers",
      resourceType: selection?.permission === ITRADE_ADMIN_PERMISSIONS.marketing ? "marketing-task"
        : selection?.permission === ITRADE_ADMIN_PERMISSIONS.trade ? "trade-document"
          : selection?.permission === ITRADE_ADMIN_PERMISSIONS.campaign ? "marketing-campaign"
            : selection?.permission === ITRADE_ADMIN_PERMISSIONS.lead ? "marketing-task-lead" : "admin-business",
      resourceId: selection?.recordId,
      requestSummary: { correlationId, ...(selection ? { permission: selection.permission } : {}),
        ...(selection?.enterpriseId ? { enterpriseId: selection.enterpriseId } : {}),
        ...(scope ? { projectId: scope.projectId } : {}) } };
  }

  private async reject(request: AdminRequest, error: unknown, correlationId: string, actor?: string,
    selection?: Pick<ITradeAdminSelection, "action" | "permission"> & Partial<Pick<ITradeAdminSelection, "enterpriseId" | "recordId">>,
    scope?: { projectId: string; workspaceId?: string }): Promise<never> {
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const safe = status === 401 ? new UnauthorizedException("Invalid administrator session")
      : status === 403 ? new ForbiddenException("Enterprise access denied")
        : status === 404 ? new NotFoundException("Enterprise or record unavailable")
          : status === 400 ? new BadRequestException("Invalid admin business selection")
            : [409, 422].includes(status) ? new HttpException("Export unavailable; narrow the current filters", status) : unavailable();
    try {
      // Original run has already rolled back. No exception text, SQL, token, raw URL or body is retained.
      await this.prisma.auditLog.create({ data: { ...this.auditData(correlationId, "failed", actor, selection, scope),
        errorMessage: "Admin business request failed (" + safe.getStatus() + ")" } });
      markFailureAudited(request);
    } catch { throw unavailable(); }
    throw safe;
  }
}
