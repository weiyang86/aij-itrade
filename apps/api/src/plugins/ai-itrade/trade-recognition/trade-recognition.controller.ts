import { Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradeRecognitionService } from "./trade-recognition.service";

/** Root registers controller/provider and admits the six original BusinessAccess event descriptors. */
@Controller("client/plugins/ai-itrade/trade-documents/:id/recognitions")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeRecognitionController {
  constructor(private readonly recognition: TradeRecognitionService, private readonly config: ConfigService) {}
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.recognition-request" })
  submit(@Req() request: ClientRequest, @Param("id") id: string, @Body() input: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.recognition.submit(request, id, input);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.recognition-list" })
  list(@Req() request: ClientRequest, @Param("id") id: string, @Query() input: unknown) { return this.recognition.list(request, id, input); }
  @Get(":recognitionId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.recognition-read" })
  detail(@Req() request: ClientRequest, @Param("id") id: string, @Param("recognitionId") recognitionId: string, @Query() input: unknown) {
    return this.recognition.detail(request, id, recognitionId, input);
  }
  @Post(":recognitionId/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.recognition-refresh" })
  refresh(@Req() request: ClientRequest, @Param("id") id: string, @Param("recognitionId") recognitionId: string, @Body() input: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.recognition.refresh(request, id, recognitionId, input);
  }
  @Post(":recognitionId/review") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.recognition-review" })
  review(@Req() request: ClientRequest, @Param("id") id: string, @Param("recognitionId") recognitionId: string, @Body() input: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.recognition.review(request, id, recognitionId, input);
  }
}
