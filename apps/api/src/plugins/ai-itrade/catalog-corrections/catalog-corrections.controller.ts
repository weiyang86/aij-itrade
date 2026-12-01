import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CatalogCorrectionsService } from "./catalog-corrections.service";
const entry = (event: "read" | "import", action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.${event}` }));

@Controller("client/plugins/ai-itrade/catalog-corrections/rows")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class CatalogCorrectionsController {
  constructor(private readonly service: CatalogCorrectionsService, private readonly config: ConfigService) {}
  @Get(":rowId") @entry("read")
  detail(@Req() r: ClientRequest, @Param("rowId") rowId: string, @Query() q: unknown) { return this.service.detail(r, rowId, q); }
  @Post(":rowId") @entry("import", "operate")
  correct(@Req() r: ClientRequest, @Param("rowId") rowId: string, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.correct(r, rowId, b);
  }
  @Get(":rowId/attempts/:attemptId/source") @entry("read")
  source(@Req() r: ClientRequest, @Param("rowId") rowId: string, @Param("attemptId") attemptId: string, @Query() q: unknown) { return this.service.source(r, rowId, attemptId, q); }
}
