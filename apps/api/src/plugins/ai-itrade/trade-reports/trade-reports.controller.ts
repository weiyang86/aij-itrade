import { Body, Controller, Get, Header, Param, Post, Query, Req, Res, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { TradeReportsService } from "./trade-reports.service";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";

/** Root owns route registration and the four fixed gate events. */
@Controller("client/plugins/ai-itrade/trade-documents/:recordId/reports")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeReportsController {
  constructor(private readonly reports: TradeReportsService) {}
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.report-create" })
  create(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Body() body: unknown) {
    return this.reports.create(request, recordId, body);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.report-list" })
  list(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Query() query: unknown) {
    return this.reports.list(request, recordId, query);
  }
  @Get(":reportId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.report-read" })
  read(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("reportId") reportId: string, @Query() query: unknown) {
    return this.reports.read(request, recordId, reportId, query);
  }
  @Get(":reportId/export")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "export", event: "trade-document.report-export" })
  async export(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("reportId") reportId: string,
    @Query() query: unknown, @Res() response: ServerResponse) {
    // No header/body/bytes before original gate success audit AND transaction commit.
    const file = await this.reports.export(request, recordId, reportId, query);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Content-Disposition", `attachment; filename="${file.originalName}"`);
    response.setHeader("Content-Length", file.bytes.length);
    response.end(file.bytes);
  }
  @Get(":reportId/word")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "export", event: "trade-document.report-export" })
  async word(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("reportId") reportId: string,
    @Query() query: unknown, @Res() response: ServerResponse) {
    const file = await this.reports.word(request, recordId, reportId, query);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    response.setHeader("Content-Disposition", `attachment; filename="${file.originalName}"`);
    response.setHeader("Content-Length", file.bytes.length);
    response.end(file.bytes);
  }
}
