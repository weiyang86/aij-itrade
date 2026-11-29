import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req, Res, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { CreateMarketingTaskDto, MarketingEnterpriseQueryDto, MarketingTaskListDto, UpdateMarketingTaskDto } from "./marketing-tasks.dto";
import { MarketingTasksService } from "./marketing-tasks.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Root registers this controller/providers; shared guards and the gate stay the only access owners. */
@Controller("client/plugins/ai-itrade/marketing-tasks")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MarketingTasksController {
  constructor(private readonly tasks: MarketingTasksService, private readonly config: ConfigService) {}

  @Get() @Header("Cache-Control", "private, no-store")
  list(@Req() request: ClientRequest, @Query(strict(MarketingTaskListDto)) query: object) {
    return this.tasks.list(request, query);
  }
  @Post() @Header("Cache-Control", "private, no-store")
  create(@Req() request: ClientRequest, @Body(strict(CreateMarketingTaskDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.tasks.create(request, body);
  }
  @Get(":id/versions") @Header("Cache-Control", "private, no-store")
  versions(@Req() request: ClientRequest, @Param("id") id: string, @Query(strict(MarketingEnterpriseQueryDto)) query: object) {
    return this.tasks.versions(request, id, query);
  }
  @Get(":id/export") @Header("Cache-Control", "private, no-store")
  async exportSnapshot(@Req() request: ClientRequest, @Param("id") id: string, @Query(strict(MarketingEnterpriseQueryDto)) query: object,
    @Res({ passthrough: true }) response: ServerResponse) {
    const snapshot = await this.tasks.exportSnapshot(request, id, query);
    response.setHeader("Content-Disposition", 'attachment; filename="marketing-task.json"');
    return snapshot;
  }
  @Get(":id") @Header("Cache-Control", "private, no-store")
  detail(@Req() request: ClientRequest, @Param("id") id: string, @Query(strict(MarketingEnterpriseQueryDto)) query: object) {
    return this.tasks.detail(request, id, query);
  }
  @Patch(":id") @Header("Cache-Control", "private, no-store")
  update(@Req() request: ClientRequest, @Param("id") id: string, @Body(strict(UpdateMarketingTaskDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.tasks.update(request, id, body);
  }
}
