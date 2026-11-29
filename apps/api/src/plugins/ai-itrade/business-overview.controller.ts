import { Controller, Get, Header, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "./entry-audit";
import { BusinessOverviewService } from "./business-overview/business-overview.service";

@Controller("client/plugins/ai-itrade/business-overview")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class BusinessOverviewController {
  constructor(private readonly service: BusinessOverviewService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.overview-read" })
  overview(@Req() request: ClientRequest, @Query() input: unknown) { return this.service.overview(request, input); }
  @Get(":metricId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.overview-details" })
  details(@Req() request: ClientRequest, @Param("metricId") id: string, @Query() input: unknown) { return this.service.details(request, id, input); }
}
