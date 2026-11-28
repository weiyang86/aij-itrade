import { BadRequestException, Controller, Get, Inject, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ADMIN_LEDGER_ENTRY } from "../admin-entry-audit";
import { ITRADE_ADMIN_PERMISSIONS, type ITradeAdminBusinessAccessPort, type ITradeAdminPermission } from "./types";
function query(input: unknown, context: boolean): string {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(x => x !== "enterpriseId")
    || (!context && Object.keys(input).length !== 0)) throw new BadRequestException();
  const id = "enterpriseId" in input ? input.enterpriseId : undefined;
  if (context && (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) throw new BadRequestException();
  return typeof id === "string" ? id : "";
}
@Controller("plugins/ai-itrade/admin/access")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class ITradeAdminScopeController {
  constructor(@Inject("ITRADE_ADMIN_BUSINESS_ACCESS") private readonly access: ITradeAdminBusinessAccessPort) {}
  private directory(request: AdminRequest, permission: ITradeAdminPermission, input: unknown) { query(input, false); return this.access.directory(request, permission); }
  private context(request: AdminRequest, permission: ITradeAdminPermission, input: unknown) {
    const enterpriseId = query(input, true);
    return this.access.run(request, { enterpriseId, permission, action: "list" }, async scope =>
      ({ projectId: scope.projectId, enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId, access: "read" }));
  }
  @Get("marketing/enterprises") @Permissions(ITRADE_ADMIN_PERMISSIONS.marketing)
  @SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY, { kind: "marketing", permission: ITRADE_ADMIN_PERMISSIONS.marketing, action: "directory" })
  marketingDirectory(@Req() request: AdminRequest, @Query() input: object) { return this.directory(request, ITRADE_ADMIN_PERMISSIONS.marketing, input); }
  @Get("marketing/context") @Permissions(ITRADE_ADMIN_PERMISSIONS.marketing)
  @SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY, { kind: "marketing", permission: ITRADE_ADMIN_PERMISSIONS.marketing, action: "list" })
  marketingContext(@Req() request: AdminRequest, @Query() input: object) { return this.context(request, ITRADE_ADMIN_PERMISSIONS.marketing, input); }
  @Get("trade/enterprises") @Permissions(ITRADE_ADMIN_PERMISSIONS.trade)
  @SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY, { kind: "trade", permission: ITRADE_ADMIN_PERMISSIONS.trade, action: "directory" })
  tradeDirectory(@Req() request: AdminRequest, @Query() input: object) { return this.directory(request, ITRADE_ADMIN_PERMISSIONS.trade, input); }
  @Get("trade/context") @Permissions(ITRADE_ADMIN_PERMISSIONS.trade)
  @SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY, { kind: "trade", permission: ITRADE_ADMIN_PERMISSIONS.trade, action: "list" })
  tradeContext(@Req() request: AdminRequest, @Query() input: object) { return this.context(request, ITRADE_ADMIN_PERMISSIONS.trade, input); }
}
