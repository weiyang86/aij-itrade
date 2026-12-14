import { Body, Controller, Get, Header, Put, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AdminRequest } from "../../../auth/auth.types";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PluginRoute, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ChannelConnectionsService } from "./service";

@Controller("admin/plugins/ai-itrade/channel-connections")
@Permissions("admin.config.manage") @PluginRoute("ai-itrade") @UseFilters(ITradeExceptionFilter)
export class ChannelConnectionsAdminController {
  constructor(private readonly connections: ChannelConnectionsService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  statuses(@Req() r: AdminRequest, @Query() q: unknown) { return this.connections.adminStatuses(r, q); }
}

@Controller("client/plugins/ai-itrade/channel-connections")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class ChannelConnectionsClientController {
  constructor(private readonly connections: ChannelConnectionsService, private readonly config: ConfigService) {}

  @Get() @Header("Cache-Control", "private, no-store")
  read(@Req() r: ClientRequest, @Query() q: unknown) { return this.connections.clientRead(r, q); }

  @Put() @Header("Cache-Control", "private, no-store")
  save(@Req() r: ClientRequest, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl"));
    return this.connections.clientSave(r, b);
  }
}
