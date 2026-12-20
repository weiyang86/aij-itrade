import { ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import { createHash } from "node:crypto";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { PrismaService } from "../../prisma/prisma.service";

/** Fail-closed project snapshot windows. take = window + 1; overflow returns 503 instead of silent truncation. */
export const ENTERPRISE_READ_WINDOW = 500;
export const SCOPED_RECORD_READ_WINDOW = 5000;

/** Persistence/composition only. AIJ remains the owner of identity, membership and grants. */
@Injectable()
export class ITradeEnterpriseRepository {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService, private readonly modules: ModuleRef) {}

  async snapshot(request: ClientRequest) {
    const claims = request.clientClaims;
    if (!claims || !request.client || claims.sub !== request.client.id) throw new UnauthorizedException();
    const now = new Date();
    const [member, session, project] = await Promise.all([
      this.prisma.memberUser.findFirst({ where: { id: claims.sub, tokenVersion: claims.tokenVersion, status: "active", deletedAt: null }, select: { id: true, nickname: true, emailVerifiedAt: true } }),
      this.prisma.clientAuthSession.findFirst({ where: { id: claims.sessionId, memberId: claims.sub, namespace: this.config.getOrThrow<string>("namespace"), status: "active", revokedAt: null, deletedAt: null, issuedAt: { lte: now }, expiresAt: { gt: now } }, select: { issuedAt: true, expiresAt: true } }),
      this.prisma.projectProfile.findFirst({ where: { code: this.config.getOrThrow<string>("projectId") + "-" + this.config.getOrThrow<string>("environment"), status: "active", deletedAt: null, organization: { status: "active", deletedAt: null } }, select: { id: true, name: true } })
    ]);
    if (!member || !session) throw new UnauthorizedException();
    if (!project) throw new ServiceUnavailableException("Project context unavailable");
    const [home, enterprises, records, notification] = await Promise.all([
      this.prisma.iTradeMemberHome.findUnique({ where: { projectId_memberId: { projectId: project.id, memberId: member.id } } }),
      this.prisma.iTradeEnterprise.findMany({ where: { projectId: project.id }, include: { workspace: { select: { id: true, name: true, status: true, deletedAt: true } } }, orderBy: { code: "asc" }, take: ENTERPRISE_READ_WINDOW + 1 }),
      this.prisma.iTradeScopedRecord.findMany({ where: { projectId: project.id }, include: { assignments: { select: { memberId: true } } }, orderBy: { sourceKey: "asc" }, take: SCOPED_RECORD_READ_WINDOW + 1 }),
      this.config.get<string[]>("enabledPlugins")?.includes("aij-notification")
        ? this.prisma.pluginInstallation.findUnique({ where: { projectId_pluginCode: { projectId: project.id, pluginCode: "aij-notification" } }, select: { status: true } })
        : Promise.resolve(null),
    ]);
    if (enterprises.length > ENTERPRISE_READ_WINDOW || records.length > SCOPED_RECORD_READ_WINDOW) {
      throw new ServiceUnavailableException("Enterprise read window exceeded");
    }
    const resolver = this.modules.get(WorkspaceContextService, { strict: false });
    const memberships = (await Promise.all(enterprises.map(async enterprise => {
      try {
        const scope = await resolver.resolve(member.id, enterprise.workspaceId, ["workspace.context.read"]);
        return { enterpriseId: enterprise.id, workspaceId: scope.workspaceId, memberId: member.id, roleCode: scope.roleCode, permissions: [...scope.permissions], active: true };
      } catch (error) {
        if (error instanceof ForbiddenException) return null;
        throw error;
      }
    }))).filter((value): value is NonNullable<typeof value> => value !== null);
    return {
      project, identity: { id: member.id, displayName: member.nickname },
      session: { active: true, validFrom: session.issuedAt.getTime(), expiresAt: session.expiresAt.getTime() },
      homeEnterpriseId: home?.homeEnterpriseId ?? null,
      businessSessionKey: member.emailVerifiedAt ? createHash("sha256").update("ai-itrade-business-ui:" + claims.sessionId).digest("hex") : null,
      inAppNavigationEnabled: notification?.status === "enabled",
      enterprises: enterprises.map(row => ({ id: row.id, projectId: row.projectId, workspaceId: row.workspaceId, workspaceName: row.workspace.name, code: row.code, name: row.name,
        active: row.status === "active" && row.workspace.status === "active" && row.workspace.deletedAt === null, synthetic: row.synthetic })),
      memberships,
      records: records.map(row => ({ id: row.id, projectId: row.projectId, enterpriseId: row.enterpriseId, kind: row.kind, title: row.title, sourceRef: row.sourceRef, synthetic: row.synthetic,
        active: row.status === "active", ownerSubjectId: row.ownerMemberId, assigneeSubjectIds: row.assignments.map(item => item.memberId) }))
    };
  }

  async audit(request: ClientRequest, action: "directory.read" | "context.read", status: "success" | "failed", enterpriseId?: string) {
    const target = typeof enterpriseId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(enterpriseId) ? enterpriseId : undefined;
    await this.prisma.auditLog.create({ data: {
      module: "ai-itrade-enterprise", action, userId: request.client?.id, userName: request.client?.nickname,
      method: "GET", path: "/api/client/plugins/ai-itrade/" + (action === "directory.read" ? "enterprises" : "enterprise-context"),
      requestSummary: { correlationId: request.correlationId ?? null, ...(target ? { enterpriseId: target } : {}) },
      status, resourceType: "plugin-enterprise", resourceId: target
    } });
  }
}
