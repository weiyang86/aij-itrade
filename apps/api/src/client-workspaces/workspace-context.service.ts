import { ForbiddenException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { ClientWorkspaceContext } from "../client-auth/client-auth.security";

const WORKSPACE_ID = /^[A-Za-z0-9_-]{1,128}$/;

@Injectable()
export class WorkspaceContextService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(memberId: string, workspaceId: string, requiredPermissions: readonly string[]): Promise<ClientWorkspaceContext> {
    if (!memberId || !WORKSPACE_ID.test(workspaceId) || !requiredPermissions.length) {
      throw new ForbiddenException("Workspace access denied");
    }
    try {
      const membership = await this.prisma.clientWorkspaceMembership.findFirst({
        where: {
          memberId,
          workspaceId,
          status: "active",
          disabledAt: null,
          removedAt: null,
          deletedAt: null,
          workspace: { is: { status: "active", deletedAt: null } },
          role: { is: { status: "active", deletedAt: null } }
        },
        select: {
          workspace: { select: { id: true, code: true, name: true } },
          role: {
            select: {
              id: true,
              code: true,
              rolePermissions: {
                where: {
                  deletedAt: null,
                  permission: { is: { status: "active", deletedAt: null } }
                },
                select: { permission: { select: { code: true } } }
              }
            }
          }
        }
      });
      if (!membership) throw new ForbiddenException("Workspace access denied");
      const permissions = [...new Set(membership.role.rolePermissions.map(grant => grant.permission.code))].sort();
      if (!requiredPermissions.every(code => permissions.includes(code))) {
        throw new ForbiddenException("Workspace access denied");
      }
      return Object.freeze({
        workspaceId: membership.workspace.id,
        workspaceCode: membership.workspace.code,
        workspaceName: membership.workspace.name,
        roleId: membership.role.id,
        roleCode: membership.role.code,
        permissions
      });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException("Workspace context unavailable");
    }
  }
}
