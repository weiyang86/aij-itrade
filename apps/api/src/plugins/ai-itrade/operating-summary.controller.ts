import { Controller, Get, Header, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "./entry-audit";
import { OperatingCalendarService } from "./operating-calendar/operating-calendar.service";
import { OperatingSummaryService } from "./operating-summary/operating-summary.service";

@Controller("client/plugins/ai-itrade/operating-summary")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class OperatingSummaryController {
  constructor(private readonly service: OperatingSummaryService, private readonly calendar: OperatingCalendarService) {}

  @Get("calendar") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.overview-read" })
  readCalendar(@Req() request: ClientRequest, @Query() input: unknown) { return this.calendar.read(request, input); }

  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.overview-read" })
  read(@Req() request: ClientRequest, @Query() input: unknown) { return this.service.read(request, input); }
}
