import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { AdminSessionClaims } from "../auth/auth.types";
import { AdminWorkspaceAccessService } from "./admin-workspace-access.service";
import type { AdminWorkspaceGrantQueryDto, UpdateAdminWorkspaceGrantDto } from "./admin-workspace-grants.dto";
import { adminWorkspaceGrantState, adminWorkspaceGrantVersion, adminWorkspaceGrantView, nextAdminWorkspaceGrantTime } from "./admin-workspace-grants.helpers";
import type { AdminGrantMutationContext, AdminWorkspaceGrantMutationPolicy } from "./admin-workspace-grants.policy";
import { ReviewedGrantRequired } from "./admin-workspace-grants.policy";

// Only this service's CAS failure qualifies for a separately authorized rejection audit.
class GrantVersionConflict extends ConflictException {
  constructor() { super("Grant changed; reload and confirm again"); }
}

@Injectable()
export class AdminWorkspaceGrantsService {
  // Source: Foundation224a2d3735ca20579b1fe2603bfb228b07a51c16. The local
  // host must explicitly bind its expansion policy; no unguarded second writer.
  constructor(private readonly access: AdminWorkspaceAccessService, private readonly config: ConfigService,
    private readonly mutationPolicy: AdminWorkspaceGrantMutationPolicy) {}

  /** Preparation of the two newly authorized B16 synthetic maintainer fixtures only.
   * Never exposed by a Controller or Runtime facade. The guarded local test tool calls
   * this original writer, so even bootstrap grants and audits have one mutation owner.
   * It cannot upgrade/restore an existing identity/grant or run on another database. */
  async initializeB16SyntheticMaintainer(tx: Prisma.TransactionClient, context: {
    projectId: string; workspaceId: string; sysUserId: string; namespace: string; correlationId: string;
  }) {
    if (this.config.get<string>("environment") !== "test" || context.namespace !== "ai-itrade:test") throw new ForbiddenException("Synthetic test preparation denied");
    const identity = await tx.$queryRaw<{ database: string; user: string }[]>`SELECT current_database() AS database,current_user AS "user"`;
    if (identity.length !== 1 || identity[0].database !== "ai_itrade_test" || identity[0].user !== "ai_itrade_test") throw new ForbiddenException("Synthetic test target denied");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
    const project = await tx.projectProfile.findFirst({ where: { id: context.projectId, code: "ai-itrade-test", environment: "test", status: "active", deletedAt: null } });
    const user = await tx.sysUser.findFirst({ where: { id: context.sysUserId, username: { in: ["itrade-b16-requester", "itrade-b16-reviewer", "itrade-b16-driftrequester"] },
      status: "active", deletedAt: null, isSuperAdmin: false }, select: { id: true, username: true } });
    const mapping = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.ai_itrade_enterprise
      WHERE project_id=${context.projectId} AND workspace_id=${context.workspaceId} AND status='active' AND synthetic=true FOR SHARE`;
    if (!project || !user || mapping.length !== 1) throw new ForbiddenException("Synthetic test fixture denied");
    const key = { namespace: context.namespace, projectId: context.projectId, workspaceId: context.workspaceId, sysUserId: user.id };
    const current = await tx.adminWorkspaceGrant.findUnique({ where: { namespace_projectId_sysUserId_workspaceId: key } });
    const prior = await tx.auditLog.findMany({ where: { module: "client-workspaces", action: "workspace_admin_grant_granted",
      resourceType: "admin_workspace_grant", status: "success", AND: [
        { requestSummary: { path: ["fixture"], equals: "B16-new-synthetic-maintainer" } },
        { requestSummary: { path: ["workspaceGrantChange", "targetSysUserId"], equals: user.id } },
      ] } });
    if (current) {
      if (current.mode !== "manage" || current.status !== "active" || current.deletedAt || prior.length !== 1
        || prior[0].resourceId !== current.id) throw new ConflictException("Synthetic preparation never restores grants");
      return { created: false, grant: current };
    }
    if (prior.length || await tx.auditLog.count({ where: { resourceType: "admin_workspace_grant",
      requestSummary: { path: ["workspaceGrantChange", "targetSysUserId"], equals: user.id } } })) throw new ConflictException("Synthetic preparation never restores grants");
    const grant = await tx.adminWorkspaceGrant.create({ data: { ...key, mode: "manage", status: "active" } });
    await tx.auditLog.create({ data: { module: "client-workspaces", action: "workspace_admin_grant_granted", status: "success",
      resourceType: "admin_workspace_grant", resourceId: grant.id, method: "POST", path: "local/ai-itrade/test/b16-fixtures",
      requestSummary: { correlationId: context.correlationId, projectId: context.projectId, workspaceId: context.workspaceId,
        namespace: context.namespace, fixture: "B16-new-synthetic-maintainer", workspaceGrantChange: {
          version: 1, targetSysUserId: user.id, before: null, after: adminWorkspaceGrantState(grant),
        } } } });
    return { created: true, grant };
  }

  /** Read the original target/grant and original audit history IN the caller's protected
   * transaction. Login timestamps are not target-authority changes. No credential fields. */
  async reviewSnapshotInTransaction(tx: Prisma.TransactionClient, context: AdminGrantMutationContext) {
    const target = await this.target(tx, context.claims.sub, context.targetSysUserId);
    const user = await tx.sysUser.findUniqueOrThrow({ where: { id: target.id }, select: {
      id: true, realName: true, username: true, tokenVersion: true, status: true, isSuperAdmin: true, deletedAt: true,
    } });
    await tx.$queryRaw`SELECT id FROM public.admin_workspace_grant WHERE namespace=${context.namespace}
      AND project_id=${context.projectId} AND workspace_id=${context.workspaceId} AND sys_user_id=${target.id} FOR SHARE`;
    const grant = await tx.adminWorkspaceGrant.findUnique({ where: { namespace_projectId_sysUserId_workspaceId: {
      namespace: context.namespace, projectId: context.projectId, workspaceId: context.workspaceId, sysUserId: target.id,
    } } });
    // Original mutations retain suspended rows. Original AuditLog also prevents a removed
    // historical row from being mistaken for a fresh never-authorized target.
    const history = await tx.auditLog.findFirst({ where: {
      module: "client-workspaces", resourceType: "admin_workspace_grant", status: "success",
      action: { in: ["workspace_admin_grant_granted", "workspace_admin_grant_changed", "workspace_admin_grant_revoked"] },
      AND: [ {requestSummary:{path:["projectId"],equals:context.projectId}},
        {requestSummary:{path:["workspaceId"],equals:context.workspaceId}},
        {requestSummary:{path:["namespace"],equals:context.namespace}},
        {requestSummary:{path:["workspaceGrantChange","targetSysUserId"],equals:target.id}} ],
    }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, resourceId: true, createdAt: true } });
    return { user, grant, history };
  }

  /** Only this primitive creates the reviewed original read grant. The host's unforgeable
   * in-process review context and all original session/RBAC/grant locks are required. */
  async applyReviewedReadInTransaction(tx: Prisma.TransactionClient, context: AdminGrantMutationContext) {
    await this.mutationPolicy.assertReviewedRead(tx, context);
    const before = await this.reviewSnapshotInTransaction(tx, context);
    if (before.grant || before.history) throw new GrantVersionConflict();
    const after = await tx.adminWorkspaceGrant.create({ data: { namespace: context.namespace,
      projectId: context.projectId, workspaceId: context.workspaceId, sysUserId: context.targetSysUserId, mode: "read", status: "active" } });
    await tx.auditLog.create({ data: { module: "client-workspaces", action: "workspace_admin_grant_granted", status: "success",
      userId: context.claims.sub,
      resourceType: "admin_workspace_grant", resourceId: after.id, method: "POST",
      path: "/api/admin/plugins/ai-itrade/admin-access-review/requests/:id/decision",
      requestSummary: { correlationId: context.correlationId, projectId: context.projectId, workspaceId: context.workspaceId,
        namespace: context.namespace, workspaceGrantChange: { version: 1, targetSysUserId: context.targetSysUserId,
        before: null, after: adminWorkspaceGrantState(after) } } } });
    await this.mutationPolicy.assertReviewedRead(tx, context);
    return after;
  }

  list(claims: AdminSessionClaims, workspaceId: string, query: AdminWorkspaceGrantQueryDto) {
    return this.access.run(claims, workspaceId, true, async (tx, { projectId }) => {
      const namespace = this.config.getOrThrow<string>("namespace"), q = query.q?.trim();
      const where: Prisma.SysUserWhereInput = {
        status: "active", deletedAt: null, isSuperAdmin: false, id: { not: claims.sub },
        ...(q ? { OR: [{ username: { contains: q, mode: "insensitive" } }, { realName: { contains: q, mode: "insensitive" } }] } : {})
      };
      // Global admin and organization locks are held by access.run throughout both reads.
      const total = await tx.sysUser.count({ where });
      const rows = await tx.sysUser.findMany({ where, orderBy: [{ username: "asc" }, { id: "asc" }],
        skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        select: { id: true, username: true, realName: true, workspaceGrants: { where: { namespace, projectId, workspaceId } } } });
      return { items: rows.map(({ workspaceGrants, ...user }) => ({ user, grant: workspaceGrants[0] ? adminWorkspaceGrantView(workspaceGrants[0]) : null })),
        page: query.page, pageSize: query.pageSize, total };
    }, ["admin.workspace.grant.manage"]);
  }

  private async target(tx: Prisma.TransactionClient, actorId: string, sysUserId: string) {
    if (sysUserId === actorId || !/^(?:c[a-z0-9]{24}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(sysUserId)) throw new NotFoundException("Administrator unavailable");
    await tx.$queryRaw`SELECT id FROM public.sys_user WHERE id=${sysUserId}
      AND status='active' AND deleted_at IS NULL AND is_super_admin=false FOR SHARE`;
    const target = await tx.sysUser.findFirst({ where: { id: sysUserId, status: "active", deletedAt: null, isSuperAdmin: false }, select: { id: true } });
    if (!target) throw new NotFoundException("Administrator unavailable");
    return target;
  }

  private async auditRejectedMutation(claims: AdminSessionClaims, workspaceId: string, sysUserId: string, correlationId?: string,
    reasonCode: "VERSION_CONFLICT" | "REVIEW_REQUIRED" = "VERSION_CONFLICT") {
    // The failed write has rolled back. Establish trusted scope again under the same owner/locks.
    await this.access.run(claims, workspaceId, true, async (tx, { projectId }) => {
      const target = await this.target(tx, claims.sub, sysUserId), namespace = this.config.getOrThrow<string>("namespace");
      await tx.$queryRaw`SELECT id FROM public.admin_workspace_grant WHERE namespace=${namespace}
        AND project_id=${projectId} AND workspace_id=${workspaceId} AND sys_user_id=${target.id} FOR SHARE`;
      const current = await tx.adminWorkspaceGrant.findUnique({ where: { namespace_projectId_sysUserId_workspaceId: { namespace, projectId, workspaceId, sysUserId: target.id } } });
      const state = current ? adminWorkspaceGrantState(current) : null;
      await tx.auditLog.create({ data: { module: "client-workspaces", action: "workspace_admin_grant_rejected", resourceType: "admin_workspace_grant", resourceId: current?.id ?? null,
        userId: claims.sub, method: "PATCH", path: "/api/admin/workspaces/:workspaceId/admin-grants/:sysUserId", status: "failed",
        requestSummary: { correlationId: correlationId || "unavailable", projectId, workspaceId, namespace, reasonCode,
          workspaceGrantChange: { version: 1, targetSysUserId: target.id, before: state, after: state } } } });
    }, ["admin.workspace.grant.manage"]);
  }

  async update(claims: AdminSessionClaims, workspaceId: string, sysUserId: string, dto: UpdateAdminWorkspaceGrantDto, correlationId?: string) {
    try {
      return await this.access.run(claims, workspaceId, true, async (tx, { projectId }) => {
        // Scope, permissions and target are current in this transaction, not a prior Guard snapshot.
        const target = await this.target(tx, claims.sub, sysUserId);
        const namespace = this.config.getOrThrow<string>("namespace");
        const scope = { namespace, projectId, workspaceId, sysUserId: target.id };
        await tx.$queryRaw`SELECT id FROM public.admin_workspace_grant WHERE namespace=${namespace}
          AND project_id=${projectId} AND workspace_id=${workspaceId} AND sys_user_id=${target.id} FOR UPDATE`;
        const before = await tx.adminWorkspaceGrant.findUnique({ where: { namespace_projectId_sysUserId_workspaceId: scope } });
        // CAS always precedes the no-op branch, including a repeated revoke or grant.
        if (dto.expectedVersion !== (before ? adminWorkspaceGrantVersion(before) : null)) throw new GrantVersionConflict();
        await this.mutationPolicy.assertDirectUpdate(tx, { namespace, projectId, workspaceId,
          targetSysUserId: target.id, claims, correlationId: correlationId || "unavailable" }, before, dto.mode);
        if ((!before && dto.mode === null) || (before && (dto.mode === null
          ? before.status === "suspended"
          : before.mode === dto.mode && before.status === "active" && before.deletedAt === null))) {
          return before ? { ...adminWorkspaceGrantView(before), unchanged: true } : null;
        }
        const after = before
          ? await tx.adminWorkspaceGrant.update({ where: { id: before.id }, data: { mode: dto.mode ?? before.mode,
            // Original migration permits active/suspended; revoked is a safe view/audit state only.
            status: dto.mode === null ? "suspended" : "active", deletedAt: dto.mode === null ? before.deletedAt : null, updatedAt: nextAdminWorkspaceGrantTime(before.updatedAt) } })
          : await tx.adminWorkspaceGrant.create({ data: { ...scope, mode: dto.mode!, status: "active" } });
        const action = dto.mode === null ? "workspace_admin_grant_revoked"
          : !before || adminWorkspaceGrantState(before).status !== "active" ? "workspace_admin_grant_granted" : "workspace_admin_grant_changed";
        await tx.auditLog.create({ data: { module: "client-workspaces", action, resourceType: "admin_workspace_grant", resourceId: after.id,
          userId: claims.sub, method: "PATCH", path: "/api/admin/workspaces/:workspaceId/admin-grants/:sysUserId", status: "success",
          requestSummary: { correlationId: correlationId || "unavailable", projectId, workspaceId, namespace, workspaceGrantChange: { version: 1, targetSysUserId: target.id,
            before: before ? adminWorkspaceGrantState(before) : null, after: adminWorkspaceGrantState(after) } } } });
        return { ...adminWorkspaceGrantView(after), unchanged: false };
      }, ["admin.workspace.grant.manage"]);
    } catch (error) {
      if (error instanceof GrantVersionConflict || error instanceof ReviewedGrantRequired) {
        try { await this.auditRejectedMutation(claims, workspaceId, sysUserId, correlationId,
          error instanceof ReviewedGrantRequired ? "REVIEW_REQUIRED" : "VERSION_CONFLICT"); }
        catch { /* Reauthorization or persistence can fail; never replace the original conflict. */ }
      }
      throw error;
    }
  }
}
