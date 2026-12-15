import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { SystemKnowledgeService } from "./service";

const entry = () => applyDecorators(Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action: "view", event: "enterprise-knowledge.query" }));
@Controller("client/plugins/ai-itrade/system-knowledge")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class SystemKnowledgeController {
  constructor(private readonly knowledge: SystemKnowledgeService, private readonly config: ConfigService) {}
  @Post("queries") @entry()
  query(@Req() request: ClientRequest, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.knowledge.query(request, body);
  }
  @Get("history") @entry()
  history(@Req() request: ClientRequest, @Query() query: unknown) { return this.knowledge.history(request, query); }
  @Get("runs/:runId") @entry()
  read(@Req() request: ClientRequest, @Param("runId") runId: string, @Query() query: unknown) {
    return this.knowledge.read(request, runId, query);
  }
}
