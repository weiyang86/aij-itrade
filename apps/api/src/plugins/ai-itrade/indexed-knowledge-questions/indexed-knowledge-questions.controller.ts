import { applyDecorators, Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { IndexedKnowledgeQuestionsService } from "./indexed-knowledge-questions.service";

const entry = (operation: string, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.indexed-question-${action}`, operation }));
@Controller("client/plugins/ai-itrade/indexed-knowledge-questions")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class IndexedKnowledgeQuestionsController {
  constructor(private readonly questions: IndexedKnowledgeQuestionsService, private readonly config: ConfigService) {}
  @Get("indexes") @entry("indexes")
  indexes(@Req() r: ClientRequest, @Query() q: unknown) { return this.questions.indexes(r, q); }
  @Post("questions") @entry("question-submit", "operate")
  submit(@Req() r: ClientRequest, @Body() b: unknown) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.questions.submit(r, b);
  }
  @Get("questions") @entry("question-list")
  list(@Req() r: ClientRequest, @Query() q: unknown) { return this.questions.list(r, q); }
  @Get("questions/:id/citations/:chunkId") @entry("citation")
  citation(@Req() r: ClientRequest, @Param("id") id: string, @Param("chunkId") chunkId: string, @Query() q: unknown) { return this.questions.citation(r, id, chunkId, q); }
  @Get("questions/:id") @entry("question-read")
  read(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.questions.read(r, id, q); }
}
