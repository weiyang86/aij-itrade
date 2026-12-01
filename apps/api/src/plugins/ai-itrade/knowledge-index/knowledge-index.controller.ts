import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { KnowledgeIndexService } from "./knowledge-index.service";

const entry = (event: string, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.index-${event}` }));
@Controller("client/plugins/ai-itrade/knowledge-index")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class KnowledgeIndexController {
  constructor(private readonly indexes: KnowledgeIndexService, private readonly config: ConfigService) {}
  @Get("sources") @entry("sources")
  sources(@Req() r: ClientRequest, @Query() q: unknown) { return this.indexes.sources(r, q); }
  @Post("builds") @entry("build", "operate")
  build(@Req() r: ClientRequest, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.indexes.build(r, b);
  }
  @Get("indexes") @entry("list")
  list(@Req() r: ClientRequest, @Query() q: unknown) { return this.indexes.list(r, q); }
  @Get("search") @entry("search")
  search(@Req() r: ClientRequest, @Query() q: unknown) { return this.indexes.search(r, q); }
  @Get("indexes/:id") @entry("read")
  read(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.indexes.read(r, id, q); }
  @Get("indexes/:id/chunks") @entry("chunks")
  chunks(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.indexes.chunks(r, id, q); }
  @Get("indexes/:id/chunks/:chunkId") @entry("source")
  source(@Req() r: ClientRequest, @Param("id") id: string, @Param("chunkId") chunkId: string, @Query() q: unknown) { return this.indexes.source(r, id, chunkId, q); }
}
