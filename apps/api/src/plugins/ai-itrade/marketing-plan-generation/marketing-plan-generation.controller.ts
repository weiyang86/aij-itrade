import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req, Res, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { PlanGenerationEnterpriseQueryDto, PlanGenerationListDto, SavePlanGenerationDto, SubmitMarketingPlanGenerationDto } from "./marketing-plan-generation.dto";
import { MarketingPlanGenerationService } from "./marketing-plan-generation.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Root registers this route and ORIGINAL fixed event vocabulary; no new permission owner. */
@Controller("client/plugins/ai-itrade/marketing-tasks/:recordId/plan-generations")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MarketingPlanGenerationController {
  constructor(private readonly generation: MarketingPlanGenerationService, private readonly config: ConfigService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.generation-list" })
  list(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Query(strict(PlanGenerationListDto)) query: object) { return this.generation.list(req, recordId, query); }
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.generation-request" })
  submit(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Body(strict(SubmitMarketingPlanGenerationDto)) body: object) {
    requireBrowserOrigin(req, this.config.getOrThrow<string>("webUrl")); return this.generation.submit(req, recordId, body);
  }
  @Get(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.generation-read" })
  detail(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Query(strict(PlanGenerationEnterpriseQueryDto)) query: object) { return this.generation.detail(req, recordId, id, query); }
  @Post(":id/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.generation-refresh" })
  refresh(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Body(strict(PlanGenerationEnterpriseQueryDto)) body: object) {
    requireBrowserOrigin(req, this.config.getOrThrow<string>("webUrl")); return this.generation.refresh(req, recordId, id, body);
  }
  @Patch(":id/result") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.result-update" })
  save(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Body(strict(SavePlanGenerationDto)) body: object) {
    requireBrowserOrigin(req, this.config.getOrThrow<string>("webUrl")); return this.generation.save(req, recordId, id, body);
  }
  @Get(":id/versions/:revision/export") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "export", event: "marketing-task.result-export" })
  async export(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("id") id: string, @Param("revision") revision: string,
    @Query(strict(PlanGenerationEnterpriseQueryDto)) query: object, @Res({ passthrough: true }) response: ServerResponse) {
    const value = await this.generation.exportVersion(req, recordId, id, revision, query);
    response.setHeader("Content-Disposition", 'attachment; filename="marketing-result.json"'); return value;
  }
}
