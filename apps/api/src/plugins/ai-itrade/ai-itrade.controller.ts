import { Controller, Get, Header, Req, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../auth/auth.types";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { RequireClientWorkspacePermissions } from "../../client-workspaces/client-workspace-permission.decorator";
import { CLIENT_WORKSPACE_PERMISSION } from "../../client-workspaces/client-workspace-permissions";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { SetMetadata } from "@nestjs/common";
import { ITradeAdminGuard, ITradeClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { ITradeHostService } from "./ai-itrade.service";

@Controller("plugins/ai-itrade")
export class ITradeHealthController {
  constructor(private readonly host: ITradeHostService) {}
  @Get("health")
  @Header("Cache-Control", "no-store")
  health() { return this.host.health(); }
}

@Controller("plugins/ai-itrade/admin")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class ITradeAdminController {
  constructor(private readonly host: ITradeHostService) {}
  @Get("context")
  @Permissions("plugin.ai-itrade.project.view")
  context(@Req() request: AdminRequest) { return this.host.admin(request); }
}

// Client session cookie is scoped to /api/client: keep the API in that namespace.
@Controller("client/plugins/ai-itrade")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class ITradeClientController {
  constructor(private readonly host: ITradeHostService) {}
  @Get("context")
  @RequireClientWorkspacePermissions(CLIENT_WORKSPACE_PERMISSION.contextRead)
  context(@Req() request: ClientRequest) { return this.host.client(request); }
}
