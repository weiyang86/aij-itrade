import { Body, Controller, Get, Header, Param, Post, Query, Req, Res, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { MarketingEnterpriseQueryDto, MarketingTaskListDto } from "../marketing-tasks/marketing-tasks.dto";
import { SaveMarketingPlanDto, SubmitMarketingPlanDto } from "./marketing-plan.dto";
import { MarketingPlanService } from "./marketing-plan.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Root alone registers this controller/providers and the original fixed business event vocabulary. */
@Controller("client/plugins/ai-itrade/marketing-tasks/:recordId/plans")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MarketingPlanController {
  constructor(private readonly plans: MarketingPlanService, private readonly config: ConfigService) {}

  @Get("sources") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.plan-sources" })
  sources(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Query(strict(MarketingTaskListDto)) query: object) {
    return this.plans.sourceCandidates(req, recordId, query);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.plan-list" })
  list(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Query(strict(MarketingTaskListDto)) query: object) {
    return this.plans.list(req, recordId, query);
  }
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.plan-submit" })
  submit(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Body(strict(SubmitMarketingPlanDto)) body: object) {
    requireBrowserOrigin(req, this.config.getOrThrow<string>("webUrl"));
    return this.plans.submit(req, recordId, body);
  }
  @Get(":planId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.plan-read" })
  detail(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("planId") planId: string, @Query(strict(MarketingEnterpriseQueryDto)) query: object) {
    return this.plans.detail(req, recordId, planId, query);
  }
  @Post(":planId/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.plan-refresh" })
  refresh(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("planId") planId: string, @Body(strict(MarketingEnterpriseQueryDto)) body: object) {
    requireBrowserOrigin(req, this.config.getOrThrow<string>("webUrl"));
    return this.plans.refresh(req, recordId, planId, body);
  }
  @Post(":planId/versions") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.plan-version-save" })
  save(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("planId") planId: string, @Body(strict(SaveMarketingPlanDto)) body: object) {
    requireBrowserOrigin(req, this.config.getOrThrow<string>("webUrl"));
    return this.plans.saveVersion(req, recordId, planId, body);
  }
  @Get(":planId/versions/:revision/export") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "export", event: "marketing-task.plan-export" })
  async export(@Req() req: ClientRequest, @Param("recordId") recordId: string, @Param("planId") planId: string, @Param("revision") revision: string,
    @Query(strict(MarketingEnterpriseQueryDto)) query: object, @Res({ passthrough: true }) response: ServerResponse) {
    const value = await this.plans.exportVersion(req, recordId, planId, revision, query);
    response.setHeader("Content-Disposition", 'attachment; filename="marketing-plan.json"');
    return value;
  }
}
