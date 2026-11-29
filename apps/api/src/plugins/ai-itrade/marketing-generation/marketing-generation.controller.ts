import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req, Res, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { MarketingEnterpriseQueryDto, MarketingTaskListDto } from "../marketing-tasks/marketing-tasks.dto";
import { SaveMarketingResultDto, SubmitMarketingGenerationDto } from "./marketing-generation.dto";
import { MarketingGenerationService } from "./marketing-generation.service";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Root registers providers/controller and the fixed gate event allowlist. */
@Controller("client/plugins/ai-itrade/marketing-generation")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MarketingGenerationController {
  constructor(private readonly generation: MarketingGenerationService, private readonly config: ConfigService) {}

  @Get(":recordId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.generation-list" })
  list(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Query(strict(MarketingTaskListDto)) query: object) {
    return this.generation.list(request, recordId, query);
  }
  @Post(":recordId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.generation-request" })
  submit(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Body(strict(SubmitMarketingGenerationDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.generation.submit(request, recordId, body);
  }
  @Get(":recordId/requests/:id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.generation-read" })
  detail(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Query(strict(MarketingEnterpriseQueryDto)) query: object) {
    return this.generation.detail(request, recordId, id, query);
  }
  @Post(":recordId/requests/:id/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.generation-refresh" })
  refresh(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Body(strict(MarketingEnterpriseQueryDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.generation.refresh(request, recordId, id, body);
  }
  @Patch(":recordId/requests/:id/result") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.result-update" })
  saveResult(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Body(strict(SaveMarketingResultDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.generation.saveResult(request, recordId, id, body);
  }
  @Get(":recordId/requests/:id/versions/:revision/export") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "export", event: "marketing-task.result-export" })
  async exportVersion(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Param("revision") revision: string,
    @Query(strict(MarketingEnterpriseQueryDto)) query: object, @Res({ passthrough: true }) response: ServerResponse) {
    const value = await this.generation.exportVersion(request, recordId, id, revision, query);
    response.setHeader("Content-Disposition", 'attachment; filename="marketing-result.json"');
    return value;
  }
}
