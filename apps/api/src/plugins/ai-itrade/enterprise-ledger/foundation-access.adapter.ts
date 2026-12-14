import { randomUUID } from "node:crypto";
import { BadRequestException, ForbiddenException, HttpException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdminRequest, AdminSessionClaims } from "../../../auth/auth.types";
import type { AdminWorkspaceAccessService } from "../../../client-workspaces/admin-workspace-access.service";
import type { PluginRuntimeAccessService } from "../../../plugin-runtime/plugin-runtime-access.service";
import type { PrismaService } from "../../../prisma/prisma.service";
import { markFailureAudited } from "../entry-audit";
import { ENTERPRISE_LEDGER_PERMISSION, type DirectoryScope, type EnterpriseLedgerAccessPort, type EnterpriseLedgerAction, type EnterpriseScope } from "./access.port";
import { entityId, unavailable } from "./dto";

const validId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function session(request: AdminRequest): AdminSessionClaims {
  const claims = request.adminSession;
  if (!claims || !validId(claims.sub) || request.user?.id !== claims.sub || !validId(claims.sessionId)
    || !Number.isSafeInteger(claims.tokenVersion) || claims.tokenVersion < 0 || !["cookie", "bearer"].includes(claims.transport)) {
    throw new UnauthorizedException("Administrator session required");
  }
  return Object.freeze({ sub: claims.sub, sessionId: claims.sessionId, tokenVersion: claims.tokenVersion, transport: claims.transport });
}
type Mapping = { id: string; workspace_id: string };

/** Plugin projection only. Root constructs this with the ORIGINAL owners, never a second grant
 * service. SuperAdmin may enumerate all active organization enterprises for the current project;
 * other administrators remain limited to explicit AdminWorkspaceGrant rows. This adapter neither
 * registers permission codes nor writes grants for an administrator.
 */
export class FoundationEnterpriseLedgerAccess implements EnterpriseLedgerAccessPort {
  constructor(private readonly prisma: Pick<PrismaService, "auditLog">,
    private readonly access: Pick<AdminWorkspaceAccessService, "run" | "scope" | "assertInTransaction">,
    private readonly plugins: Pick<PluginRuntimeAccessService, "assertEnabledInTransaction">) {}

  async directory<T>(request: AdminRequest, operation: (scope: DirectoryScope) => Promise<T>): Promise<T> {
    const cid = validId(request.correlationId) ? request.correlationId : randomUUID();
    let actor: AdminSessionClaims | undefined;
    try {
      actor = session(request); const claims = actor;
      return await this.access.run(claims, null, false, async (tx, context) => {
        await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
        // SuperAdmin enumerates every active organization Workspace bound to a current-project
        // enterprise. Ordinary administrators stay on explicit AdminWorkspaceGrant rows only.
        const workspaceIds = Object.freeze(context.isSuperAdmin
          ? (await tx.$queryRaw<{ workspace_id: string }[]>`
              SELECT DISTINCT e.workspace_id FROM public.ai_itrade_enterprise e
              JOIN public.client_workspace w ON w.id=e.workspace_id
              WHERE e.project_id=${context.projectId} AND e.status='active'
                AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL
                AND w.personal_owner_member_id IS NULL
              ORDER BY e.workspace_id FOR SHARE`).map(row => row.workspace_id)
          : [...new Set((await tx.adminWorkspaceGrant.findMany({
            where: this.access.scope(claims.sub, context.projectId), select: { workspaceId: true },
          })).map(grant => grant.workspaceId))].sort());
        const check = async () => {
          const current = await this.access.assertInTransaction(tx, claims, null, false, [ENTERPRISE_LEDGER_PERMISSION]);
          if (current.projectId !== context.projectId) throw new ForbiddenException();
          await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
          // Original owner takes the membership advisory lock and locks the current grant/Workspace.
          for (const id of workspaceIds) {
            const scoped = await this.access.assertInTransaction(tx, claims, id, false, [ENTERPRISE_LEDGER_PERMISSION]);
            if (scoped.projectId !== context.projectId) throw new ForbiddenException();
          }
        };
        await check();
        const result = await operation(Object.freeze({ tx, projectId: context.projectId, actorSysUserId: claims.sub, correlationId: cid, workspaceIds }));
        await check();
        await tx.auditLog.create({ data: this.audit("directory", cid, "success", claims.sub, context.projectId) });
        await check();
        return result; // Original run checks its real session clock again after the callback.
      }, [ENTERPRISE_LEDGER_PERMISSION]);
    } catch (error) { return this.reject(request, error, "directory", cid, actor?.sub); }
  }

  async run<T>(request: AdminRequest, selection: { enterpriseId: string; action: "enterprise" | "members" },
    operation: (scope: EnterpriseScope) => Promise<T>): Promise<T> {
    const cid = validId(request.correlationId) ? request.correlationId : randomUUID();
    let actor: AdminSessionClaims | undefined, scope: EnterpriseScope | undefined;
    const action = selection?.action === "members" ? "members" : "enterprise";
    try {
      actor = session(request); const claims = actor;
      if (!selection || !["enterprise", "members"].includes(selection.action)
        || Object.keys(selection).some(key => !["enterpriseId", "action"].includes(key))) throw new BadRequestException();
      const id = entityId(selection.enterpriseId);
      return await this.access.run(claims, null, false, async (tx, context) => {
        await this.plugins.assertEnabledInTransaction(tx, context.projectId, "ai-itrade");
        const mapping = await this.mapping(tx, context.projectId, id);
        const resolved = Object.freeze({ tx, projectId: context.projectId, workspaceId: mapping.workspace_id,
          enterpriseId: id, actorSysUserId: claims.sub, correlationId: cid });
        scope = resolved;
        const check = async () => {
          const current = await this.access.assertInTransaction(tx, claims, resolved.workspaceId, false, [ENTERPRISE_LEDGER_PERMISSION]);
          if (current.projectId !== resolved.projectId) throw new ForbiddenException();
          await this.plugins.assertEnabledInTransaction(tx, resolved.projectId, "ai-itrade");
          if ((await this.mapping(tx, resolved.projectId, id)).workspace_id !== resolved.workspaceId) throw new NotFoundException();
        };
        await check(); const result = await operation(resolved); await check();
        await tx.auditLog.create({ data: this.audit(action, cid, "success", claims.sub, resolved.projectId, resolved.workspaceId, id) });
        await check(); return result;
      }, [ENTERPRISE_LEDGER_PERMISSION]);
    } catch (error) { return this.reject(request, error, action, cid, actor?.sub, scope); }
  }

  async auditEntryRejection(request: AdminRequest, action: EnterpriseLedgerAction): Promise<void> {
    const actor = request.adminSession?.sub === request.user?.id && validId(request.user?.id) ? request.user.id : undefined;
    await this.prisma.auditLog.create({ data: { ...this.audit(action, validId(request.correlationId) ? request.correlationId : randomUUID(), "failed", actor),
      errorMessage: "Enterprise ledger entry rejected" } });
    markFailureAudited(request);
  }
  private async mapping(tx: Prisma.TransactionClient, projectId: string, id: string): Promise<Mapping> {
    const rows = await tx.$queryRaw<Mapping[]>`SELECT e.id,e.workspace_id FROM public.ai_itrade_enterprise e
      JOIN public.client_workspace w ON w.id=e.workspace_id WHERE e.project_id=${projectId} AND e.id=${id} AND e.status='active'
      AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL AND w.personal_owner_member_id IS NULL FOR SHARE OF e,w`;
    if (rows.length !== 1) throw new NotFoundException("Enterprise unavailable");
    return rows[0];
  }
  private audit(action: EnterpriseLedgerAction, cid: string, status: "success" | "failed", actor?: string, projectId?: string,
    workspaceId?: string, enterpriseId?: string): Prisma.AuditLogCreateInput {
    return { module: "ai-itrade-admin", action: "enterprise-ledger." + action, status, userId: actor, workspaceId,
      resourceType: "enterprise-ledger", resourceId: enterpriseId, method: "GET", path: "/api/admin/plugins/ai-itrade/enterprise-ledger",
      requestSummary: { correlationId: cid, permission: ENTERPRISE_LEDGER_PERMISSION,
        ...(projectId ? { projectId } : {}), ...(enterpriseId ? { enterpriseId } : {}) } };
  }
  private async reject(request: AdminRequest, error: unknown, action: EnterpriseLedgerAction, cid: string, actor?: string,
    scope?: EnterpriseScope): Promise<never> {
    const code = error instanceof HttpException ? error.getStatus() : 503;
    const safe = code === 400 ? new BadRequestException("Invalid enterprise ledger query") : code === 401 ? new UnauthorizedException("Administrator session required")
      : code === 403 ? new ForbiddenException("Enterprise access denied") : code === 404 ? new NotFoundException("Enterprise unavailable") : unavailable();
    try {
      // Original transaction has rolled back; do not retain raw SQL, request URL, token or exception text.
      await this.prisma.auditLog.create({ data: { ...this.audit(action, cid, "failed", actor, scope?.projectId, scope?.workspaceId, scope?.enterpriseId),
        errorMessage: "Enterprise ledger request rejected (" + safe.getStatus() + ")" } });
      markFailureAudited(request);
    } catch { throw unavailable(); }
    throw safe;
  }
}
