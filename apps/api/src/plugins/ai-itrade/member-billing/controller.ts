import { Body, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PluginRoute, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { billingPermissions, MemberBillingService } from "./service";

@Controller("client/plugins/ai-itrade/member-billing")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MemberBillingController {
  constructor(private readonly billing: MemberBillingService, private readonly config: ConfigService) {}

  @Get() @Header("Cache-Control", "private, no-store")
  read(@Req() request: ClientRequest, @Query() query: unknown) { return this.billing.read(request, query); }

  @Get("demo-applications") @Header("Cache-Control", "private, no-store")
  demoApplications(@Req() request: ClientRequest, @Query() query: unknown) { return this.billing.readDemoApplications(request, query); }

  @Post("demo-applications") @Header("Cache-Control", "private, no-store")
  simulateActivation(@Req() request: ClientRequest, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.billing.simulateActivation(request, body);
  }

  @Post("requests") @Header("Cache-Control", "private, no-store")
  create(@Req() request: ClientRequest, @Body() body: unknown) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.billing.create(request, body);
  }
}

@Controller("admin/plugins/ai-itrade/member-billing")
@Permissions(...billingPermissions)
@PluginRoute("ai-itrade")
@UseFilters(ITradeExceptionFilter)
export class MemberBillingAdminController {
  constructor(private readonly billing: MemberBillingService) {}

  @Get("requests") @Header("Cache-Control", "private, no-store")
  list(@Req() request: AdminRequest, @Query() query: unknown) { return this.billing.list(request, query); }

  @Post("requests/:id/complete") @Header("Cache-Control", "private, no-store")
  complete(@Req() request: AdminRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.billing.complete(request, id, body);
  }
}
