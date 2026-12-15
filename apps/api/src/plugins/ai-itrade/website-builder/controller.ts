import { applyDecorators, Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT, type ITradeEntryAudit } from "../entry-audit";
import { WEBSITE_RUN_EVENT, WEBSITE_SUBMIT_EVENT, WebsiteBuilderService } from "./service";

const entry = (action: ITradeEntryAudit["action"], event: string) => applyDecorators(Header("Cache-Control", "private, no-store"),
  Header("X-Content-Type-Options", "nosniff"), SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action, event } satisfies ITradeEntryAudit));

@Controller("client/plugins/ai-itrade/website-builder")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class WebsiteBuilderController {
  constructor(private readonly website: WebsiteBuilderService, private readonly config: ConfigService) {}

  @Post("runs") @HttpCode(202) @entry("operate", WEBSITE_SUBMIT_EVENT)
  submit(@Req() request: ClientRequest, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.website.submit(request, body);
  }

  @Get("runs/:runId") @entry("view", WEBSITE_RUN_EVENT)
  read(@Req() request: ClientRequest, @Param("runId") runId: string, @Query() query: unknown) {
    return this.website.read(request, runId, query);
  }
}
