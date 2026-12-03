import { applyDecorators, Body, Controller, Get, Header, Param, Patch, Post, Query, Req, SetMetadata, UploadedFile, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FileInterceptor } from "@nestjs/platform-express";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { ClientUploadFile } from "../../../files/client-files.dto";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import type { KnowledgeEvent } from "./owner.port";
import { EnterpriseKnowledgeService } from "./enterprise-knowledge.service";

const entry = (event: KnowledgeEvent, action: "view" | "operate" = "view") => applyDecorators(
  Header("Cache-Control", "private, no-store"), Header("X-Content-Type-Options", "nosniff"),
  SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action, event: `enterprise-knowledge.${event}` }));

/** Registration remains root-owned. Service performs strict raw-key validation BEFORE transform. */
@Controller("client/plugins/ai-itrade/enterprise-knowledge")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class EnterpriseKnowledgeController {
  constructor(private readonly knowledge: EnterpriseKnowledgeService, private readonly config: ConfigService) {}
  private origin(request: ClientRequest) { requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl")); }
  @Post("unified/query") @entry("query")
  queryUnified(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.knowledge.queryUnified(r, b); }
  @Post("unified/questions") @entry("question-submit", "operate")
  submitUnified(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.knowledge.submitUnified(r, b); }
  @Get("unified/questions") @entry("question-list")
  unifiedHistory(@Req() r: ClientRequest, @Query() q: unknown) { return this.knowledge.unifiedHistory(r, q); }

  @Get("documents") @entry("list")
  list(@Req() r: ClientRequest, @Query() q: unknown) { return this.knowledge.list(r, q); }
  @Post("documents") @entry("create", "operate")
  create(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.knowledge.create(r, b); }
  @Post("documents/import") @entry("import", "operate")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 50 * 1024, files: 1, fields: 3 } }))
  importFile(@Req() r: ClientRequest, @Body() b: unknown, @UploadedFile() file?: ClientUploadFile) {
    this.origin(r); return this.knowledge.importFile(r, b, file);
  }
  @Get("documents/:id/source") @entry("source")
  source(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.knowledge.source(r, id, q); }
  @Get("documents/:id") @entry("read")
  read(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.knowledge.read(r, id, q); }
  @Get("documents/:id/versions") @entry("versions")
  versions(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.knowledge.versions(r, id, q); }
  @Get("documents/:id/versions/:revision") @entry("version-read")
  version(@Req() r: ClientRequest, @Param("id") id: string, @Param("revision") revision: string, @Query() q: unknown) { return this.knowledge.version(r, id, revision, q); }
  @Patch("documents/:id") @entry("update", "operate")
  update(@Req() r: ClientRequest, @Param("id") id: string, @Body() b: unknown) { this.origin(r); return this.knowledge.update(r, id, b); }
  @Post("query") @entry("query")
  query(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.knowledge.query(r, b); }
  @Get("questions") @entry("question-list")
  listQuestions(@Req() r: ClientRequest, @Query() q: unknown) { return this.knowledge.listQuestions(r, q); }
  @Post("questions") @entry("question-submit", "operate")
  submitQuestion(@Req() r: ClientRequest, @Body() b: unknown) { this.origin(r); return this.knowledge.submitQuestion(r, b); }
  @Get("questions/:questionId/citations/:documentId") @entry("citation")
  citation(@Req() r: ClientRequest, @Param("questionId") qid: string, @Param("documentId") did: string, @Query() q: unknown) {
    return this.knowledge.citation(r, qid, did, q);
  }
  @Get("questions/:id") @entry("question-read")
  readQuestion(@Req() r: ClientRequest, @Param("id") id: string, @Query() q: unknown) { return this.knowledge.readQuestion(r, id, q); }
}
