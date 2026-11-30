import { Controller, Get, Header, Inject, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "./ai-itrade.guards";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { personalPreferencesQuery } from "./personal-preferences/personal-preferences.dto";
import { ITradePersonalPreferencesAccess } from "./personal-preferences-access.bridge";
@Controller("client/plugins/ai-itrade/portal-settings")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class ITradePortalSettingsController {
  constructor(@Inject("ITRADE_PERSONAL_PREFERENCES_ACCESS") private readonly access: ITradePersonalPreferencesAccess) {}
  @Get() @Header("Cache-Control", "private, no-store")
  read(@Req() request: ClientRequest, @Query() query: unknown) { personalPreferencesQuery(query); return this.access.context(request); }
}
