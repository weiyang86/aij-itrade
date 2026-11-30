import { ArgumentsHost, Body, Catch, Controller, Get, Header, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../auth/auth.types";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { ITradeAdminGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { failureAudited } from "./entry-audit";
import { AdminAccessReviewService } from "./admin-access-review/admin-access-review.service";
import { ACCESS_REVIEW_PERMISSIONS as P, ITradeAdminAccessReviewOwner } from "./admin-access-review-owner.bridge";

@Catch()
export class AdminAccessReviewExceptionFilter extends ITradeExceptionFilter {
  constructor(private readonly owner: ITradeAdminAccessReviewOwner) { super(); }
  override async catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<AdminRequest>();
    if (!failureAudited(request)) {
      try { await this.owner.auditEntryRejection(request); } catch { error = new Error("Audit unavailable"); }
    }
    return super.catch(error, host);
  }
}
@Controller("admin/plugins/ai-itrade/admin-access-review")
@UseFilters(AdminAccessReviewExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class AdminAccessReviewController {
  constructor(private readonly service: AdminAccessReviewService) {}
  @Get("enterprises") @Permissions(P.view) @Header("Cache-Control", "private, no-store")
  directory(@Req() request: AdminRequest, @Query() query: object) { return this.service.directory(request, query); }
  @Get("targets") @Permissions(P.view) @Header("Cache-Control", "private, no-store")
  targets(@Req() request: AdminRequest, @Query() query: object) { return this.service.targets(request, query); }
  @Get("requests") @Permissions(P.view) @Header("Cache-Control", "private, no-store")
  list(@Req() request: AdminRequest, @Query() query: object) { return this.service.list(request, query); }
  @Get("requests/:id") @Permissions(P.view) @Header("Cache-Control", "private, no-store")
  detail(@Req() request: AdminRequest, @Param("id") id: string, @Query() query: object) { return this.service.detail(request, id, query); }
  @Post("requests") @Permissions(P.view, P.request) @Header("Cache-Control", "private, no-store")
  create(@Req() request: AdminRequest, @Body() body: object) { return this.service.create(request, body); }
  @Post("requests/:id/decision") @Permissions(P.view, P.review) @Header("Cache-Control", "private, no-store")
  decide(@Req() request: AdminRequest, @Param("id") id: string, @Query() query: object, @Body() body: object) {
    return this.service.decide(request, id, query, body);
  }
}
