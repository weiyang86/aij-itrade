import { ForbiddenException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef } from "@nestjs/core";
import type { ITradeHostContext, ITradeHostHealth } from "@aij/contracts";
import type { AdminRequest } from "../../auth/auth.types";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { MenusService } from "../../menus/menus.service";
import { PermissionsService } from "../../rbac/permissions.service";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class ITradeHostService {
  constructor(private readonly config: ConfigService, private readonly prisma: PrismaService, private readonly modules: ModuleRef) {}
  health(): ITradeHostHealth {
    const capabilities = this.config.getOrThrow<{ auth: boolean; clientAuth: boolean; database: boolean }>("capabilities");
    const missing = ["auth", "clientAuth", "database"].filter(key => !capabilities[key as keyof typeof capabilities]);
    return { code: "ai-itrade", configured: !missing.length, startupLoaded: true, ready: false, lifecycle: "not-checked", missing };
  }
  private async project() {
    try {
      const project = await this.prisma.projectProfile.findFirst({
        where: { code: this.config.getOrThrow<string>("projectId") + "-" + this.config.getOrThrow<string>("environment"), status: "active", deletedAt: null, organization: { status: "active", deletedAt: null } },
        select: { id: true, name: true }
      });
      if (!project) throw new ServiceUnavailableException();
      return project;
    } catch { throw new ServiceUnavailableException("Project context unavailable"); }
  }
  async admin(request: AdminRequest): Promise<ITradeHostContext> {
    if (!request.user?.id) throw new ForbiddenException();
    const [project, authorization, menus] = await Promise.all([
      this.project(), this.modules.get(PermissionsService, { strict: false }).current(request.user.id),
      this.modules.get(MenusService, { strict: false }).mine(request.user.id)
    ]);
    const flatten = (nodes: typeof menus): typeof menus => nodes.flatMap(node => [node, ...flatten(node.children)]);
    return {
      audience: "admin", identity: { id: request.user.id, displayName: request.user.realName }, project,
      currentScope: { kind: "project", ...project, role: authorization.roles.join(", "), permissions: authorization.effectivePermissions },
      permissions: authorization.effectivePermissions,
      navigationItems: [...flatten(menus).filter(node => node.path === "/admin/plugins/ai-itrade").map(node => ({ id: node.id, label: node.title, href: node.path!, permission: "plugin.ai-itrade.project.view" })),
        ...(authorization.effectivePermissions.includes("admin.client.read") ? [{ id: "core-client-accounts", label: "底座客户账号", href: "/auth/clients", permission: "admin.client.read" }] : [])],
      plugin: { code: "ai-itrade", configured: this.health().configured, enabled: true, installation: "enabled" }, correlationId: request.correlationId ?? null
    };
  }
  async client(request: ClientRequest): Promise<ITradeHostContext> {
    const scope = request.workspaceContext;
    if (!request.client?.id || !scope) throw new ForbiddenException();
    return {
      audience: "client", identity: { id: request.client.id, displayName: request.client.nickname }, project: await this.project(),
      currentScope: { kind: "workspace", id: scope.workspaceId, name: scope.workspaceName, role: scope.roleCode, permissions: [...scope.permissions] },
      permissions: [...scope.permissions], navigationItems: [{ id: "overview", label: "工作区概览", href: "/ai-itrade", permission: "workspace.context.read" }],
      plugin: { code: "ai-itrade", configured: this.health().configured, enabled: true, installation: "enabled" }, correlationId: request.correlationId ?? null
    };
  }
}
