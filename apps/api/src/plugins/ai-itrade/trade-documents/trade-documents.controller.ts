import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradeDocumentsService } from "./trade-documents.service";

@Controller("client/plugins/ai-itrade/trade-documents")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeDocumentsController {
  constructor(private readonly documents: TradeDocumentsService) {}
  @Get()
  list(@Req() request: ClientRequest, @Query() query: unknown) { return this.documents.list(request, query); }
  @Post()
  create(@Req() request: ClientRequest, @Body() body: unknown) { return this.documents.create(request, body); }
  @Get(":id")
  read(@Req() request: ClientRequest, @Param("id") id: string, @Query() query: unknown) { return this.documents.read(request, id, query); }
  @Patch(":id")
  update(@Req() request: ClientRequest, @Param("id") id: string, @Body() body: unknown) { return this.documents.update(request, id, body); }
  @Delete(":id")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.delete" })
  delete(@Req() request: ClientRequest, @Param("id") id: string, @Body() body: unknown) { return this.documents.delete(request, id, body); }
  @Get(":id/versions")
  versions(@Req() request: ClientRequest, @Param("id") id: string, @Query() query: unknown) { return this.documents.versions(request, id, query); }
  @Get(":id/file")
  async download(@Req() request: ClientRequest, @Param("id") id: string, @Query() query: unknown, @Res() response: ServerResponse) {
    // run resolves only AFTER the gate's successful audit and transaction commit.
    const file = await this.documents.download(request, id, query);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", /^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType) ? file.mimeType : "application/octet-stream");
    const name = Array.from(file.originalName).filter(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).join("");
    response.setHeader("Content-Disposition", `attachment; filename="trade-document"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16))}`);
    response.setHeader("Content-Length", file.bytes.length);
    response.end(file.bytes);
  }
}
