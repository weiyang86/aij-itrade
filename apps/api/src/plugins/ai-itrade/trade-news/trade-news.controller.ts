import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradeNewsService } from "./trade-news.service";

const entry = (event: string, action: "view" | "operate" | "export" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.news-${action}`, operation: event }));
/** Root registers after original Gate fixed vocabulary + real owner adapter are ready. */
@Controller("client/plugins/ai-itrade/trade-news")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeNewsController {
  constructor(private readonly news: TradeNewsService, private readonly config: ConfigService) {}
  @Get("sources") @entry("sources")
  sources(@Req() r: ClientRequest, @Query() q: unknown) { return this.news.sources(r, q); }
  @Post("questions") @entry("question-submit", "operate")
  submit(@Req() r: ClientRequest, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.news.submit(r, b);
  }
  @Get("questions") @entry("question-list")
  list(@Req() r: ClientRequest, @Query() q: unknown) { return this.news.list(r, q); }
  @Get("questions/:id/source") @entry("source")
  source(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.news.source(r, id, q); }
  @Get("questions/:id/export") @entry("export", "export")
  export(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.news.export(r, id, q); }
  @Get("questions/:id") @entry("question-read")
  read(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.news.read(r, id, q); }
}
