import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { LakehouseGovernanceService } from "./lakehouse-governance.service";
const entry = (action: "view" | "operate" | "export") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.governance-${action}` }));

@Controller("client/plugins/ai-itrade/lakehouse-governance")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class LakehouseGovernanceController {
  constructor(private readonly service: LakehouseGovernanceService, private readonly config: ConfigService) {}
  @Get() @entry("view")
  view(@Req() r: ClientRequest, @Query() q: unknown) { return this.service.view(r, q); }
  @Post("checks") @entry("operate")
  check(@Req() r: ClientRequest, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.check(r, b);
  }
  @Post("repairs/:ruleId") @entry("operate")
  repair(@Req() r: ClientRequest, @Param("ruleId") ruleId: string, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.repair(r, ruleId, b);
  }
  @Get("export") @entry("export")
  export(@Req() r: ClientRequest, @Query() q: unknown) { return this.service.export(r, q); }
}
