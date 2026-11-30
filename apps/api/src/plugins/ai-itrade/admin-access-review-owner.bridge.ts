import { createHash, randomUUID } from "node:crypto";
import { ConflictException, ForbiddenException, HttpException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import type { AdminRequest, AdminSessionClaims } from "../../auth/auth.types";
import { AuthService } from "../../auth/auth.service";
import { ManagementAccessService } from "../../rbac/management-access.service";
import { PermissionsService } from "../../rbac/permissions.service";
import { AdminWorkspaceAccessService } from "../../client-workspaces/admin-workspace-access.service";
import { AdminWorkspaceGrantsService } from "../../client-workspaces/admin-workspace-grants.service";
import { adminWorkspaceGrantVersion } from "../../client-workspaces/admin-workspace-grants.helpers";
import type { AdminGrantMutationContext } from "../../client-workspaces/admin-workspace-grants.policy";
import { ReviewedGrantRequired } from "../../client-workspaces/admin-workspace-grants.policy";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { AuditProjectContext } from "../../audit-log/audit-project-context";
import { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import { PrismaService } from "../../prisma/prisma.service";
import { markFailureAudited } from "./entry-audit";
import type { PageQuery } from "./admin-access-review/dto";
import type { AdminAccessReviewAccessPort, AdminAccessReviewGrantPort, ApplicantReference, ReviewDirectoryScope,
  ReviewScope, ReviewEvent } from "./admin-access-review/ports";

export const ACCESS_REVIEW_PERMISSIONS = {
  view: "plugin.ai-itrade.admin-access.view", request: "plugin.ai-itrade.admin-access.request", review: "plugin.ai-itrade.admin-access.review",
} as const;
const required = (event: ReviewEvent) => [ACCESS_REVIEW_PERMISSIONS.view,
  ...(event === "create" ? [ACCESS_REVIEW_PERMISSIONS.request] : event === "decision" ? [ACCESS_REVIEW_PERMISSIONS.review] : [])];
const grantManage = "admin.workspace.grant.manage";
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
type Enterprise = { id: string; workspace_id: string };
type LiveReview = { scope: ReviewScope; event: ReviewEvent; participants: Map<string, AdminSessionClaims>; applyingTarget?: string };

/** Composition over Foundation's original session/RBAC/grant writer. No grant, identity,
 * session or audit store is owned here. Each operation and its audits share ONE transaction. */
export class ITradeAdminAccessReviewOwner implements AdminAccessReviewAccessPort, AdminAccessReviewGrantPort {
  private original?: AdminWorkspaceAccessService;
  private writer?: AdminWorkspaceGrantsService;
  private readonly live = new WeakMap<object, LiveReview>();
  constructor(private readonly prisma: PrismaService, private readonly modules: ModuleRef, private readonly config: ConfigService,
    private readonly plugins: PluginRuntimeAccessService, private readonly projects: AuditProjectContext) {}
  private auth() { return this.modules.get(AuthService, { strict: false }); }
  private permissions() { return this.modules.get(PermissionsService, { strict: false }); }
  private access() {
    return this.original ??= new AdminWorkspaceAccessService(this.prisma, this.modules.get(ManagementAccessService, { strict: false }),
      this.permissions(), this.auth(), this.config, this.modules.get(WorkspaceContextService, { strict: false }), this.projects);
  }
  /** Legacy route and reviewed primitive are the SAME original writer, with a mandatory
   * host policy. Its in-process transaction capability cannot be supplied in an HTTP body. */
  originalGrantWriter() {
    return this.writer ??= new AdminWorkspaceGrantsService(this.access(), this.config, {
      assertDirectUpdate: async (tx, c, before, mode) => {
        const mapped = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.ai_itrade_enterprise
          WHERE project_id=${c.projectId} AND workspace_id=${c.workspaceId} LIMIT 1`;
        if (!mapped.length || mode === null) return; // Immediate original revocation remains available.
        if (before && before.mode === mode && before.status === "active" && before.deletedAt === null) return;
        throw new ReviewedGrantRequired();
      },
      assertReviewedRead: async (tx, c) => {
        const live = this.live.get(tx);
        if (!live || live.event !== "decision" || live.applyingTarget !== c.targetSysUserId
          || live.scope.actorSysUserId !== c.claims.sub || live.scope.projectId !== c.projectId
          || live.scope.namespace !== c.namespace || live.scope.workspaceId !== c.workspaceId) throw new ForbiddenException("Reviewed enterprise access required");
        await this.assertScope(live.scope, live.scope.actorSession, required("decision"));
      },
    });
  }
  private claims(request: AdminRequest): AdminSessionClaims {
    const c = request.adminSession;
    if (!c || c.sub !== request.user?.id || !c.sessionId || !Number.isSafeInteger(c.tokenVersion)
      || !["cookie", "bearer"].includes(c.transport)) throw new UnauthorizedException("Invalid administrator session");
    return Object.freeze({ ...c });
  }
  private async enterprise(tx: Prisma.TransactionClient, projectId: string, id: string): Promise<Enterprise> {
    const rows = await tx.$queryRaw<Enterprise[]>`SELECT e.id,e.workspace_id FROM public.ai_itrade_enterprise e
      JOIN public.client_workspace w ON w.id=e.workspace_id WHERE e.project_id=${projectId} AND e.id=${id} AND e.status='active'
      AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL AND w.personal_owner_member_id IS NULL FOR SHARE OF e,w`;
    if (rows.length !== 1) throw new NotFoundException("Enterprise unavailable");
    return rows[0];
  }
  private async assertScope(s: Pick<ReviewScope, "tx" | "projectId" | "enterpriseId" | "workspaceId">,
    claims: Readonly<AdminSessionClaims>, permissions: string[]) {
    const context = await this.access().assertInTransaction(s.tx, claims, s.workspaceId, true, [grantManage, ...permissions]);
    await this.plugins.assertEnabledInTransaction(s.tx, context.projectId, "ai-itrade");
    const e = await this.enterprise(s.tx, context.projectId, s.enterpriseId);
    if (context.projectId !== s.projectId || e.workspace_id !== s.workspaceId) throw new ForbiddenException("Enterprise access denied");
  }
  private async authority(tx: Prisma.TransactionClient, claims: Readonly<AdminSessionClaims>, projectId: string, workspaceId: string) {
    const actor = await this.permissions().authorizeInTransaction(tx, claims.sub, ["admin.workspace.read", "admin.workspace.manage", grantManage,
      ACCESS_REVIEW_PERMISSIONS.view, ACCESS_REVIEW_PERMISSIONS.request]);
    const grant = await tx.adminWorkspaceGrant.findFirst({ where: { ...this.access().scope(claims.sub, projectId), workspaceId, mode: "manage" } });
    if (!grant) throw new ForbiddenException("Organization maintenance denied");
    return digest([1, projectId, workspaceId, claims.sub, actor.roles, actor.permissions, actor.effectivePermissions, adminWorkspaceGrantVersion(grant)]);
  }
  private audit(correlationId: string, action: string, status: "success" | "failed", actor?: string,
    scope?: Pick<ReviewScope, "projectId" | "enterpriseId" | "workspaceId">, requestId?: string): Prisma.AuditLogCreateInput {
    return { module: "ai-itrade-admin", action: "access-review." + action, status, userId: actor,
      resourceType: "admin-access-request", resourceId: requestId, method: action === "create" || action === "decision" ? "POST" : "GET",
      path: "/api/admin/plugins/ai-itrade/admin-access-review", requestSummary: { correlationId,
        ...(scope ? { projectId: scope.projectId, enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId } : {}) } };
  }
  async auditEntryRejection(request: AdminRequest) {
    await this.prisma.auditLog.create({ data: this.audit(request.correlationId || randomUUID(), "entry", "failed", request.user?.id) });
    markFailureAudited(request);
  }
  async directory<T>(request: AdminRequest, operation: (scope: ReviewDirectoryScope) => Promise<T>): Promise<T> {
    const claims = this.claims(request), correlationId = request.correlationId || randomUUID();
    return this.protected(request, "directory", async () => this.access().run(claims, null, true, async (tx, { projectId }) => {
      await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
      const grants = await tx.adminWorkspaceGrant.findMany({ where: { ...this.access().scope(claims.sub, projectId), mode: "manage" }, select: { workspaceId: true } });
      const permissions = (await this.permissions().authorizeInTransaction(tx, claims.sub, [grantManage, ACCESS_REVIEW_PERMISSIONS.view])).effectivePermissions;
      const scope: ReviewDirectoryScope = { tx, projectId, namespace: this.config.getOrThrow<string>("namespace"), actorSysUserId: claims.sub,
        actorSession: claims, permissions, correlationId, workspaceIds: [...new Set(grants.map(g => g.workspaceId))].sort() };
      const value = await operation(scope);
      await tx.auditLog.create({ data: this.audit(correlationId, "directory", "success", claims.sub) });
      await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
      await this.access().assertInTransaction(tx, claims, null, true, [grantManage, ACCESS_REVIEW_PERMISSIONS.view]);
      return value;
    }, [grantManage, ACCESS_REVIEW_PERMISSIONS.view], tx => this.auth().assertSessionsInTransaction(tx, [claims])));
  }
  async run<T>(request: AdminRequest, event: ReviewEvent, selection: { enterpriseId: string; requestId?: string }, operation: (scope: ReviewScope) => Promise<T>): Promise<T> {
    const claims = this.claims(request), correlationId = request.correlationId || randomUUID();
    const participants = new Map<string, AdminSessionClaims>([[claims.sessionId, claims]]);
    return this.protected(request, event, async () => this.access().run(claims, null, true, async (tx, { projectId }) => {
      const e = await this.enterprise(tx, projectId, selection.enterpriseId);
      const checks: (() => Promise<void>)[] = [];
      const partial = { tx, projectId, enterpriseId: e.id, workspaceId: e.workspace_id };
      await this.assertScope(partial, claims, required(event));
      const session = await tx.adminAuthSession.findUniqueOrThrow({ where: { id: claims.sessionId }, select: { expiresAt: true } });
      const permissions = (await this.permissions().resolveInTransaction(tx, claims.sub)).effectivePermissions;
      const scope: ReviewScope = Object.freeze({ ...partial, namespace: this.config.getOrThrow<string>("namespace"), actorSysUserId: claims.sub,
        actorSession: claims, actorSessionExpiresAt: session.expiresAt,
        // Only an actual applicant needs request authority. Review-only actors may decide.
        actorAuthorityFingerprint: event === "create" ? await this.authority(tx, claims, projectId, e.workspace_id) : digest(["not-applicant"]),
        permissions, correlationId, registerFinalCheck: (check: () => Promise<void>) => { checks.push(check); } });
      this.live.set(tx, { scope, event, participants });
      try {
        const value = await operation(scope);
        for (const check of checks) await check();
        await this.assertScope(scope, claims, required(event));
        await tx.auditLog.create({ data: this.audit(correlationId, event, "success", claims.sub, scope, selection.requestId) });
        await this.assertScope(scope, claims, required(event));
        for (const check of checks) await check();
        return value;
      } finally { this.live.delete(tx); }
    }, [grantManage, ...required(event)], tx => this.auth().assertSessionsInTransaction(tx, [...participants.values()])));
  }
  private async protected<T>(request: AdminRequest, action: string, operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      await this.prisma.auditLog.create({ data: this.audit(request.correlationId || randomUUID(), action, "failed", request.user?.id) });
      markFailureAudited(request);
      if (error instanceof HttpException) throw error;
      throw error; // Global iTrade filter suppresses persistence details, fails closed 503.
    }
  }
  private context(scope: ReviewScope, targetSysUserId: string): AdminGrantMutationContext {
    if (this.live.get(scope.tx)?.scope !== scope) throw new ForbiddenException("Review context required");
    return { projectId: scope.projectId, namespace: scope.namespace, workspaceId: scope.workspaceId, targetSysUserId,
      claims: scope.actorSession, correlationId: scope.correlationId };
  }
  async targets(scope: ReviewScope, query: PageQuery) {
    this.context(scope, scope.actorSysUserId);
    const where: Prisma.SysUserWhereInput = { status: "active", deletedAt: null, isSuperAdmin: false, id: { not: scope.actorSysUserId } };
    const total = await scope.tx.sysUser.count({ where });
    const rows = await scope.tx.sysUser.findMany({ where, orderBy: [{ username: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * 20, take: 20, select: { id: true, realName: true, username: true } });
    return { ...query, total, items: rows.map(u => ({ sysUserId: u.id, displayName: u.realName || u.username })) };
  }
  async snapshot(scope: ReviewScope, targetSysUserId: string) {
    const s = await this.originalGrantWriter().reviewSnapshotInTransaction(scope.tx, this.context(scope, targetSysUserId));
    return { target: { sysUserId: s.user.id, displayName: s.user.realName || s.user.username }, targetFingerprint: digest(s.user),
      grantFingerprint: s.grant ? adminWorkspaceGrantVersion(s.grant) : s.history ? digest(["historical", s.history.id]) : null,
      grant: s.grant ? { kind: "existing" as const, id: s.grant.id, mode: s.grant.mode, status: s.grant.status, deleted: s.grant.deletedAt !== null }
        : s.history ? { kind: "existing" as const, id: s.history.resourceId || s.history.id, mode: "historical", status: "revoked", deleted: true }
          : { kind: "never-granted" as const } };
  }
  async assertApplicantCurrent(scope: ReviewScope, applicant: ApplicantReference) {
    const claims: AdminSessionClaims = { sub: applicant.sysUserId, sessionId: applicant.sessionId, tokenVersion: applicant.tokenVersion, transport: applicant.transport };
    await this.assertScope(scope, claims, [ACCESS_REVIEW_PERMISSIONS.view, ACCESS_REVIEW_PERMISSIONS.request]);
    if (await this.authority(scope.tx, claims, scope.projectId, scope.workspaceId) !== applicant.authorityFingerprint) throw new ConflictException("Applicant authority changed");
    const live = this.live.get(scope.tx);
    if (!live || live.scope !== scope) throw new ForbiddenException("Review context required");
    live.participants.set(claims.sessionId, claims);
  }
  async applyRead(scope: ReviewScope, targetSysUserId: string, expected: { targetFingerprint: string; grantFingerprint: string | null }) {
    const before = await this.snapshot(scope, targetSysUserId);
    if (before.targetFingerprint !== expected.targetFingerprint || before.grantFingerprint !== expected.grantFingerprint
      || before.grant.kind !== "never-granted") throw new ConflictException("Original grant changed");
    const live = this.live.get(scope.tx);
    if (!live || live.scope !== scope || live.event !== "decision") throw new ForbiddenException("Review decision required");
    live.applyingTarget = targetSysUserId;
    try {
      const grant = await this.originalGrantWriter().applyReviewedReadInTransaction(scope.tx, this.context(scope, targetSysUserId));
      return { grantId: grant.id, fingerprint: adminWorkspaceGrantVersion(grant) };
    } finally { delete live.applyingTarget; }
  }
}
