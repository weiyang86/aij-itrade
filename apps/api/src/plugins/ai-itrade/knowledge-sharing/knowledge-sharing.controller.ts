import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import type { SharingEvent } from "./ports";
import { KnowledgeSharingService } from "./knowledge-sharing.service";

const entry = (event: SharingEvent, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.sharing-${event}` }));
/** Candidate only: root owns registration/DI, existing guard events and success envelope interceptor. */
@Controller("client/plugins/ai-itrade/knowledge-sharing")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class KnowledgeSharingController {
  constructor(private readonly sharing: KnowledgeSharingService, private readonly config: ConfigService) {}
  private origin(r: ClientRequest) { requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); }
  @Get("sources") @entry("sources")
  sources(@Req() r: ClientRequest, @Query() q: unknown) { return this.sharing.sources(r, q); }
  // The Gate derives mine/review requirements from the service's fixed event, never this HTTP queue alone.
  @Get("requests") @entry("mine")
  requests(@Req() r: ClientRequest, @Query() q: unknown) { return this.sharing.requests(r, q); }
  @Post("requests") @entry("apply", "operate")
  apply(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.sharing.apply(r, b); }
  @Get("requests/:id") @entry("read")
  read(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.sharing.read(r, id, q); }
  @Post("requests/:id/decision") @entry("decision", "operate")
  decision(@Req() r: ClientRequest, @Param("id") id: string, @Body() b: unknown) { this.origin(r); return this.sharing.decision(r, id, b); }
  @Post("requests/:id/publish") @entry("publish", "operate")
  publish(@Req() r: ClientRequest, @Param("id") id: string, @Body() b: unknown) { this.origin(r); return this.sharing.publish(r, id, b); }
  @Post("requests/:id/withdraw") @entry("withdraw", "operate")
  withdraw(@Req() r: ClientRequest, @Param("id") id: string, @Body() b: unknown) { this.origin(r); return this.sharing.withdraw(r, id, b); }
  @Get("published") @entry("published")
  published(@Req() r: ClientRequest, @Query() q: unknown) { return this.sharing.published(r, q); }
  @Post("query") @entry("query")
  query(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.sharing.query(r, b); }
  @Get("publications/:id/source") @entry("source")
  source(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.sharing.source(r, id, q); }
}
