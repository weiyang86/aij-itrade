import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { ClientAuthService } from "../../client-auth/client-auth.service";
import type { ClientClaims } from "../../client-auth/client-auth.security";
import { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import type { InAppAccessPort, InAppAuditEvent, InAppAuditPort, InAppScope } from "./in-app";

/** Composition adapter over original project/plugin, namespace membership, session and AuditLog owners. */
@Injectable()
export class InAppOwnerAdapter implements InAppAccessPort, InAppAuditPort {
  constructor(private readonly plugins: PluginRuntimeAccessService, private readonly auth: ClientAuthService, private readonly config: ConfigService) {}
  async project(tx: Prisma.TransactionClient, expectedProjectId?: string) {
    const id = await this.plugins.projectId(tx);
    if (expectedProjectId !== undefined && expectedProjectId !== id) throw new ForbiddenException("Notification scope unavailable");
    await this.plugins.assertEnabledInTransaction(tx, id, "aij-notification");
    return id;
  }
  async recipient(tx: Prisma.TransactionClient, scope: InAppScope) {
    await this.project(tx, scope.projectId);
    const members = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.member_user
      WHERE id=${scope.recipientId} AND status='active' AND deleted_at IS NULL FOR SHARE`;
    if (members.length !== 1) throw new NotFoundException("Notification recipient unavailable");
    // Directed reuse of AdminClientDirectory.ensureScopedMember; MemberUser has no invented namespace field.
    const namespace = this.config.getOrThrow<string>("namespace");
    const member = await tx.memberUser.findFirst({ where: { id: scope.recipientId, status: "active", deletedAt: null, OR: [
      { authSessions: { some: { namespace, deletedAt: null } } },
      { consentRecords: { some: { namespace, deletedAt: null } } },
      { authTokens: { some: { purpose: { in: [`client-email-verification:${namespace}`, `client-password-reset:${namespace}`] }, deletedAt: null } } }
    ] }, select: { id: true } });
    if (!member) throw new NotFoundException("Notification recipient unavailable");
  }
  async client(tx: Prisma.TransactionClient, claims: ClientClaims): Promise<InAppScope> {
    const projectId = await this.project(tx);
    await this.auth.assertSessionInTransaction(tx, claims);
    return { projectId, recipientId: claims.sub };
  }
  async recheckClient(tx: Prisma.TransactionClient, claims: ClientClaims, scope: InAppScope) {
    if (scope.recipientId !== claims.sub) throw new ForbiddenException("Notification scope unavailable");
    await this.project(tx, scope.projectId);
    await this.auth.assertActiveSessionInTransaction(tx, claims);
    await this.auth.assertSessionInTransaction(tx, claims);
  }
  async record(tx: Prisma.TransactionClient, event: InAppAuditEvent) {
    const paths = { in_app_delivered: "/internal/notifications/in-app", in_app_listed: "/api/client/notifications/in-app",
      in_app_opened: "/api/client/notifications/in-app/:id", in_app_read: "/api/client/notifications/in-app/:id/read" } as const;
    if (!Object.hasOwn(paths, event.action)) throw new ForbiddenException("Notification audit unavailable");
    await tx.auditLog.create({ data: { module: "aij-notification", action: event.action, status: "success",
      method: event.action === "in_app_delivered" ? "JOB" : event.action === "in_app_read" ? "PATCH" : "GET",
      path: paths[event.action], resourceType: "notification_in_app_message", resourceId: event.resourceId,
      // Do not put MemberUser into a SysUser identity field or copy message/session/provider content.
      requestSummary: { projectId: event.projectId, recipientId: event.recipientId,
        ...(event.correlationId && /^[A-Za-z0-9._:-]{1,200}$/.test(event.correlationId) ? { correlationId: event.correlationId } : {}),
        ...(event.changed === undefined ? {} : { changed: event.changed }) } } });
  }
}
