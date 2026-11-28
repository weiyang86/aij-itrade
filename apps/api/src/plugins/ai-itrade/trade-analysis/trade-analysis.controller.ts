import { Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradeAnalysisService } from "./trade-analysis.service";

/** Root registers controller, model provider and the eight original BusinessAccess descriptors. */
@Controller("client/plugins/ai-itrade/trade-documents/:id/analyses")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeAnalysisController {
  constructor(private readonly analysis: TradeAnalysisService, private readonly config: ConfigService) {}
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.analysis-request" })
  submit(@Req() request: ClientRequest, @Param("id") id: string, @Body() input: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.analysis.submit(request, id, input);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.analysis-list" })
  list(@Req() request: ClientRequest, @Param("id") id: string, @Query() input: unknown) { return this.analysis.list(request, id, input); }
  @Get(":analysisId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.analysis-read" })
  detail(@Req() request: ClientRequest, @Param("id") id: string, @Param("analysisId") analysisId: string, @Query() input: unknown) {
    return this.analysis.detail(request, id, analysisId, input);
  }
  @Post(":analysisId/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.analysis-refresh" })
  refresh(@Req() request: ClientRequest, @Param("id") id: string, @Param("analysisId") analysisId: string, @Body() input: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.analysis.refresh(request, id, analysisId, input);
  }
  @Post(":analysisId/review") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.analysis-review" })
  review(@Req() request: ClientRequest, @Param("id") id: string, @Param("analysisId") analysisId: string, @Body() input: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.analysis.review(request, id, analysisId, input);
  }
  @Get(":analysisId/reviews") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.analysis-reviews" })
  reviews(@Req() request: ClientRequest, @Param("id") id: string, @Param("analysisId") analysisId: string, @Query() input: unknown) {
    return this.analysis.reviews(request, id, analysisId, input);
  }
  @Get(":analysisId/reviews/:revision") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.analysis-review-read" })
  reviewVersion(@Req() request: ClientRequest, @Param("id") id: string, @Param("analysisId") analysisId: string, @Param("revision") revision: string, @Query() input: unknown) {
    return this.analysis.reviewVersionRead(request, id, analysisId, revision, input);
  }
}
