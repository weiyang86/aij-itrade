import { BadRequestException, Controller, Get, Header, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "./entry-audit";
import { BusinessOverviewService } from "./business-overview/business-overview.service";

/** Only an explicit scalar v=2 selects the additive contract; defaults remain v1. */
export function selectOverviewVersion(input: unknown): { v2: boolean; query: unknown } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { v2: false, query: input };
  if (!Object.hasOwn(input, "v")) return { v2: false, query: input };
  const { v, ...query } = input as Record<string, unknown>;
  if (v !== "2") throw new BadRequestException({ code: "BUSINESS_OVERVIEW_VERSION_INVALID" });
  return { v2: true, query };
}

@Controller("client/plugins/ai-itrade/business-overview")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class BusinessOverviewController {
  constructor(private readonly service: BusinessOverviewService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.overview-read" })
  overview(@Req() request: ClientRequest, @Query() input: unknown) {
    const { v2, query } = selectOverviewVersion(input);
    return v2 ? this.service.overviewV2(request, query) : this.service.overview(request, query);
  }
  @Get(":metricId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.overview-details" })
  details(@Req() request: ClientRequest, @Param("metricId") id: string, @Query() input: unknown) {
    const { v2, query } = selectOverviewVersion(input);
    return v2 ? this.service.detailsV2(request, id, query) : this.service.details(request, id, query);
  }
}
