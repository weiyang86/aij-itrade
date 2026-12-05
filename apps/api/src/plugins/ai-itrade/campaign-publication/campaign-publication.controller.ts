import { Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CampaignPublicationListDto, CampaignPublicationQueryDto, DirectPublishCampaignDto, PublishCampaignDto, WithdrawCampaignPublicationDto } from "./campaign-publication.dto";
import type { PublicCampaignRequest } from "./campaign-publication.ports";
import { CampaignPublicationService } from "./campaign-publication.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Candidate only: root registers original guards, DI adapters, events and reviewed schema. */
@Controller("client/plugins/ai-itrade/campaign-publications")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class CampaignPublicationController {
  constructor(private readonly publications: CampaignPublicationService, private readonly config: ConfigService) {}
  @Post("direct") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-publication-direct-publish" })
  publishDirect(@Req() request: ClientRequest, @Body(strict(DirectPublishCampaignDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl")); return this.publications.publishDirect(request, body);
  }
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-publication-publish" })
  publish(@Req() r: ClientRequest, @Body(strict(PublishCampaignDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.publications.publish(r, b);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-publication-list" })
  list(@Req() r: ClientRequest, @Query(strict(CampaignPublicationListDto)) q: object) { return this.publications.list(r, q); }
  @Get(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.campaign-publication-read" })
  detail(@Req() r: ClientRequest, @Param("id") id: string, @Query(strict(CampaignPublicationQueryDto)) q: object) { return this.publications.detail(r, id, q); }
  @Post(":id/withdraw") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.campaign-publication-withdraw" })
  withdraw(@Req() r: ClientRequest, @Param("id") id: string, @Body(strict(WithdrawCampaignPublicationDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.publications.withdraw(r, id, b);
  }
}

/** Public access has its own real lifecycle/audit port; never synthesizes a ClientRequest or global admin. */
@Controller("public/plugins/ai-itrade/campaigns")
@UseFilters(ITradeExceptionFilter)
export class PublicCampaignController {
  constructor(private readonly publications: CampaignPublicationService) {}
  @Get(":slug") @Header("Cache-Control", "no-store")
  detail(@Req() r: PublicCampaignRequest, @Param("slug") slug: string) {
    return this.publications.publicDetail({ method: r.method, path: r.path, correlationId: r.correlationId }, slug);
  }
}
