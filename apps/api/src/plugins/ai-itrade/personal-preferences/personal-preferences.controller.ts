import { Body, Controller, Get, Header, Put, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { PersonalPreferencesService } from "./personal-preferences.service";
import { personalPreferencesQuery } from "./personal-preferences.dto";

/** Candidate only: root registers controller/providers and original access transaction. */
@Controller("client/plugins/ai-itrade/personal-preferences")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class PersonalPreferencesController {
  constructor(private readonly preferences: PersonalPreferencesService, private readonly config: ConfigService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  read(@Req() request: ClientRequest, @Query() query: unknown) { return this.preferences.read(request, query); }

  @Put() @Header("Cache-Control", "private, no-store")
  save(@Req() request: ClientRequest, @Body() body: unknown, @Query() query: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    // PUT query cannot introduce a second scope channel either.
    if (query === undefined) query = {};
    // The service's read-query validator is shared with GET without a DB read.
    personalPreferencesQuery(query);
    return this.preferences.save(request, body);
  }
}
