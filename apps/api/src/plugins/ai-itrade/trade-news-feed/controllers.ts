import { Body, Controller, Get, Header, Post, Put, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PluginRoute, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradePrivateGuard, ITradeEnterpriseClientGuard } from "../ai-itrade.guards";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradeNewsFeedService } from "./service";
@Controller('admin/plugins/ai-itrade/news-settings')
@Permissions('admin.config.manage') @PluginRoute('ai-itrade') @UseFilters(ITradeExceptionFilter)
export class TradeNewsSettingsController {
  constructor(private readonly news: TradeNewsFeedService) {}
  @Get() @Header('Cache-Control','private, no-store') read(@Req() r: AdminRequest) { return this.news.adminRead(r); }
  @Put() @Header('Cache-Control','private, no-store') save(@Req() r: AdminRequest, @Body() b: unknown) { return this.news.adminSave(r,b); }
  @Post('refresh') @Header('Cache-Control','private, no-store') refresh(@Req() r: AdminRequest) { return this.news.enqueue(r); }
}
@Controller('client/plugins/ai-itrade/news-feed')
@UseFilters(ITradeExceptionFilter) @UseGuards(ITradePrivateGuard,ITradeEnterpriseClientGuard,PluginEnabledGuard) @SetMetadata(PLUGIN_ROUTE_CODE,'ai-itrade')
export class TradeNewsFeedController {
  constructor(private readonly news: TradeNewsFeedService, private readonly config: ConfigService) {}
  @Get() @Header('Cache-Control','private, no-store') @SetMetadata(ITRADE_ENTRY_AUDIT,{kind:'enterprise-knowledge',action:'view',event:'enterprise-knowledge.news-view'})
  list(@Req() r: ClientRequest,@Query() q: unknown) { return this.news.list(r,q); }
  @Post('materials') @Header('Cache-Control','private, no-store') @SetMetadata(ITRADE_ENTRY_AUDIT,{kind:'enterprise-knowledge',action:'operate',event:'enterprise-knowledge.import'})
  import(@Req() r: ClientRequest,@Body() b: unknown) { requireBrowserOrigin(r,this.config.getOrThrow<string>('webUrl')); return this.news.importMaterial(r,b); }
}
