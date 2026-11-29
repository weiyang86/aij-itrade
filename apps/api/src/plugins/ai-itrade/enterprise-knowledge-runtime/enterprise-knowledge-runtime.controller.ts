import { Body, Controller, Header, Param, Post, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { EnterpriseKnowledgeRuntimeService } from "./enterprise-knowledge-runtime.service";

/** Not registered here. Root keeps questions disabled until its real integration is verified. */
@Controller("client/plugins/ai-itrade/enterprise-knowledge")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class EnterpriseKnowledgeRuntimeController {
  constructor(private readonly runtime: EnterpriseKnowledgeRuntimeService, private readonly config: ConfigService) {}
  @Post("questions/:id/refresh")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "enterprise-knowledge", action: "operate", event: "enterprise-knowledge.question-refresh" })
  refresh(@Req() request: ClientRequest, @Param("id") id: string, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.runtime.refresh(request, id, body);
  }
}
