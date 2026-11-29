import { Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CampaignReviewListDto, CampaignReviewQueryDto, DecideCampaignReviewDto, SubmitCampaignReviewDto } from "./campaign-review.dto";
import { CampaignReviewService } from "./campaign-review.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Root registers only with the extended original gate and reviewed SQL. */
@Controller("client/plugins/ai-itrade/campaign-reviews")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class CampaignReviewController {
  constructor(private readonly reviews: CampaignReviewService, private readonly config: ConfigService) {}
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-review-submit" })
  submit(@Req() r: ClientRequest, @Body(strict(SubmitCampaignReviewDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.reviews.submit(r, b);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-review-list" })
  list(@Req() r: ClientRequest, @Query(strict(CampaignReviewListDto)) q: object) { return this.reviews.list(r, q); }
  @Get(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-review-read" })
  detail(@Req() r: ClientRequest, @Param("id") id: string, @Query(strict(CampaignReviewQueryDto)) q: object) { return this.reviews.detail(r, id, q); }
  @Post(":id/decision") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-review-decide" })
  decide(@Req() r: ClientRequest, @Param("id") id: string, @Body(strict(DecideCampaignReviewDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.reviews.decide(r, id, b);
  }
}
