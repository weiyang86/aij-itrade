import { Controller, Get, Param, Query, Req, Res, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradePdfEvidenceService } from "./trade-pdf-evidence.service";

@Controller("client/ai-itrade/trade-pdf-evidence")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradePdfEvidenceController {
  constructor(private readonly evidence: TradePdfEvidenceService) {}
  @Get(":reportId")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.pdf-evidence-read" })
  async read(@Req() request: ClientRequest, @Param("reportId") reportId: string, @Query() query: unknown,
    @Res({ passthrough: true }) response: ServerResponse) {
    const manifest = await this.evidence.read(request, reportId, query);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return manifest; // Original global interceptor owns the success envelope.
  }
  @Get(":reportId/download")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "export", event: "trade-document.pdf-evidence-export" })
  async download(@Req() request: ClientRequest, @Param("reportId") reportId: string, @Query() query: unknown, @Res() response: ServerResponse) {
    // The original owner transaction (including audit) must COMMIT before the first header.
    const file = await this.evidence.download(request, reportId, query);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Content-Disposition", `attachment; filename="${file.originalName}"`);
    response.setHeader("Content-Length", file.bytes.length);
    response.end(file.bytes);
  }
}
