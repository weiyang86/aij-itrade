import { Body, Controller, Get, Header, Put, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PluginRoute, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { CommunicationSettingsService } from "./service";
@Controller("admin/plugins/ai-itrade/communication-settings")
@Permissions("admin.config.manage") @PluginRoute("ai-itrade") @UseFilters(ITradeExceptionFilter)
export class CommunicationSettingsAdminController {
  constructor(private readonly settings: CommunicationSettingsService) {}
  @Get() @Header("Cache-Control", "private, no-store") read(@Req() r: AdminRequest, @Query() q: unknown) { return this.settings.read(r, q); }
  @Put() @Header("Cache-Control", "private, no-store") save(@Req() r: AdminRequest, @Body() b: unknown, @Query() q: unknown) { return this.settings.save(r, b, q); }
}
@Controller("client/plugins/ai-itrade/communication-settings")
@UseFilters(ITradeExceptionFilter) @UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard) @SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class CommunicationSettingsClientController {
  constructor(private readonly settings: CommunicationSettingsService) {}
  @Get() @Header("Cache-Control", "private, no-store") read(@Req() r: ClientRequest, @Query() q: unknown) { return this.settings.client(r, q); }
}
