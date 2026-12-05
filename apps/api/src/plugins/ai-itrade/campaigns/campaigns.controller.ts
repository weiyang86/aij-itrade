import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import { CampaignListDto, CreateCampaignDto, EnsureGenerationCampaignDto, UpdateCampaignDto } from "./campaigns.dto";
import { CampaignsService } from "./campaigns.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Unregistered candidate: root supplies original guard/filter/gate and reviewed migrations. */
@Controller("client/plugins/ai-itrade/campaigns")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService, private readonly config: ConfigService) {}
  @Post("for-generation") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-ensure" })
  ensureForGeneration(@Req() request: ClientRequest,@Body(strict(EnsureGenerationCampaignDto)) body: object) {
    requireBrowserOrigin(request,this.config.getOrThrow<string>("webUrl")); return this.campaigns.ensureForGeneration(request,body);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-list" })
  list(@Req() r: ClientRequest, @Query(strict(CampaignListDto)) q: object) { return this.campaigns.list(r, q); }

  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-create" })
  create(@Req() r: ClientRequest, @Body(strict(CreateCampaignDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.campaigns.create(r, b);
  }
  @Get(":campaignId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-read" })
  detail(@Req() r: ClientRequest, @Param("campaignId") id: string, @Query(strict(MarketingEnterpriseQueryDto)) q: object) {
    return this.campaigns.detail(r, id, q);
  }
  @Patch(":campaignId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-update" })
  update(@Req() r: ClientRequest, @Param("campaignId") id: string, @Body(strict(UpdateCampaignDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.campaigns.update(r, id, b);
  }
  @Get(":campaignId/versions") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-versions" })
  versions(@Req() r: ClientRequest, @Param("campaignId") id: string, @Query(strict(CampaignListDto)) q: object) {
    return this.campaigns.versions(r, id, q);
  }
}
