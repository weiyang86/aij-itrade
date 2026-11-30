import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { PdfKnowledgeService } from "./pdf-knowledge.service";

const entry = (event: string, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.pdf-${event}` }));
@Controller("client/plugins/ai-itrade/pdf-knowledge")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class PdfKnowledgeController {
  constructor(private readonly pdf: PdfKnowledgeService, private readonly config: ConfigService) {}
  @Get("imports") @entry("list")
  list(@Req() r: ClientRequest, @Query() q: unknown) { return this.pdf.list(r, q); }
  @Post("imports") @entry("import", "operate")
  create(@Req() r: ClientRequest, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.pdf.create(r, b);
  }
  @Get("imports/:id/source") @entry("source")
  source(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.pdf.source(r, id, q); }
  @Get("imports/:id") @entry("read")
  read(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.pdf.read(r, id, q); }
}
