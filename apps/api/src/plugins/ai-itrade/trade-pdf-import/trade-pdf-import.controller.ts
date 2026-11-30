import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradePdfImportService } from "./trade-pdf-import.service";

const entry = (event: string, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action, event: `trade-document.pdf-${event}` }));
@Controller("client/ai-itrade/trade-pdf-imports")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradePdfImportController {
  constructor(private readonly imports: TradePdfImportService, private readonly config: ConfigService) {}
  @Post("preview") @entry("preview")
  preview(@Req() request: ClientRequest, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl")); return this.imports.preview(request, body);
  }
  @Post() @entry("import", "operate")
  create(@Req() request: ClientRequest, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl")); return this.imports.create(request, body);
  }
  @Get() @entry("list")
  list(@Req() request: ClientRequest, @Query() query: unknown) { return this.imports.list(request, query); }
  @Get(":id/source") @entry("source")
  source(@Req() request: ClientRequest, @Param("id") id: string, @Query() query: unknown) { return this.imports.source(request, id, query); }
  @Get(":id") @entry("read")
  read(@Req() request: ClientRequest, @Param("id") id: string, @Query() query: unknown) { return this.imports.read(request, id, query); }
}
