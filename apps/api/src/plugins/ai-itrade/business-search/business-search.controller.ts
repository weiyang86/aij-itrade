import { Controller, Get, Header, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { BusinessSearchService } from "./business-search.service";
import { BUSINESS_SEARCH_ENTRY, businessSearchEntryAudit } from "./entry-audit";

@Controller("client/ai-itrade/business-search")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class BusinessSearchController {
  constructor(private readonly searchService: BusinessSearchService) {}
  @Get() @Header("Cache-Control", "private, no-store") @Header("X-Content-Type-Options", "nosniff")
  @SetMetadata(BUSINESS_SEARCH_ENTRY, true)
  @SetMetadata(ITRADE_ENTRY_AUDIT, businessSearchEntryAudit(undefined))
  search(@Req() request: ClientRequest, @Query() query: unknown) { return this.searchService.search(request, query); }
}
