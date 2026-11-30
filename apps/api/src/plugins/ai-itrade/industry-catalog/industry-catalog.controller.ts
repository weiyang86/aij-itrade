import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { IndustryCatalogService } from "./industry-catalog.service";
const entry = (event: string, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.${event}` }));

/** Root registers controller/providers and retains the original response envelope/interceptors. */
@Controller("client/plugins/ai-itrade/industry-catalog")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class IndustryCatalogController {
  constructor(private readonly service: IndustryCatalogService, private readonly config: ConfigService) {}
  @Get("directory") @entry("list")
  directory(@Req() r: ClientRequest, @Query() q: unknown) { return this.service.directory(r, q); }
  @Get("batches") @entry("list")
  batches(@Req() r: ClientRequest, @Query() q: unknown) { return this.service.list(r, q); }
  @Post("batches") @entry("import", "operate")
  create(@Req() r: ClientRequest, @Body() b: unknown) { requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.import(r, b); }
  @Get("batches/:id") @entry("read")
  detail(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.service.detail(r, id, q); }
  @Get("sources/:rowId") @entry("version-read")
  source(@Req() r: ClientRequest, @Param("rowId") id: string, @Query() q: unknown) { return this.service.source(r, id, q); }
  @Post("query") @entry("query")
  query(@Req() r: ClientRequest, @Body() b: unknown) { requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.query(r, b); }
}
