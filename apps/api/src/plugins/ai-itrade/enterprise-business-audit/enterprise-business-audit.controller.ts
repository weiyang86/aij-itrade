import { Controller, Get, Header, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ADMIN_LEDGER_ENTRY } from "../admin-entry-audit";
import { BUSINESS_AUDIT_KINDS, BUSINESS_AUDIT_PERMISSION, PLATFORM_AUDIT_PERMISSION, type BusinessAuditKind } from "./contracts";
import { EnterpriseBusinessAuditService } from "./enterprise-business-audit.service";

const entry = (kind: BusinessAuditKind) => SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY,
  Object.freeze({ kind: BUSINESS_AUDIT_KINDS[kind].ownerKind, permission: BUSINESS_AUDIT_KINDS[kind].permission, action: "list" }));

/** Explicit static handlers are visible to the ORIGINAL global AdminAuthorizationGuard.
 * Class metadata requires both audit permissions AND each handler's single domain permission.
 * Root owns registration and original rejection audit wiring; no AuthenticatedAdmin exception.
 */
@Controller("admin/plugins/ai-itrade/business-audit")
@Permissions(PLATFORM_AUDIT_PERMISSION, BUSINESS_AUDIT_PERMISSION)
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class EnterpriseBusinessAuditController {
  constructor(private readonly audit: EnterpriseBusinessAuditService) {}

  @Get("marketing-task/enterprises") @Permissions(BUSINESS_AUDIT_KINDS["marketing-task"].permission) @entry("marketing-task")
  @Header("Cache-Control", "private, no-store")
  marketingEnterprises(@Req() r: AdminRequest, @Query() q: object) { return this.audit.directory(r, "marketing-task", q); }
  @Get("trade-document/enterprises") @Permissions(BUSINESS_AUDIT_KINDS["trade-document"].permission) @entry("trade-document")
  @Header("Cache-Control", "private, no-store")
  tradeEnterprises(@Req() r: AdminRequest, @Query() q: object) { return this.audit.directory(r, "trade-document", q); }
  @Get("marketing-campaign/enterprises") @Permissions(BUSINESS_AUDIT_KINDS["marketing-campaign"].permission) @entry("marketing-campaign")
  @Header("Cache-Control", "private, no-store")
  campaignEnterprises(@Req() r: AdminRequest, @Query() q: object) { return this.audit.directory(r, "marketing-campaign", q); }
  @Get("marketing-task-lead/enterprises") @Permissions(BUSINESS_AUDIT_KINDS["marketing-task-lead"].permission) @entry("marketing-task-lead")
  @Header("Cache-Control", "private, no-store")
  leadEnterprises(@Req() r: AdminRequest, @Query() q: object) { return this.audit.directory(r, "marketing-task-lead", q); }

  @Get("marketing-task") @Permissions(BUSINESS_AUDIT_KINDS["marketing-task"].permission) @entry("marketing-task")
  @Header("Cache-Control", "private, no-store")
  marketing(@Req() r: AdminRequest, @Query() q: object) { return this.audit.list(r, "marketing-task", q); }
  @Get("trade-document") @Permissions(BUSINESS_AUDIT_KINDS["trade-document"].permission) @entry("trade-document")
  @Header("Cache-Control", "private, no-store")
  trade(@Req() r: AdminRequest, @Query() q: object) { return this.audit.list(r, "trade-document", q); }
  @Get("marketing-campaign") @Permissions(BUSINESS_AUDIT_KINDS["marketing-campaign"].permission) @entry("marketing-campaign")
  @Header("Cache-Control", "private, no-store")
  campaigns(@Req() r: AdminRequest, @Query() q: object) { return this.audit.list(r, "marketing-campaign", q); }
  @Get("marketing-task-lead") @Permissions(BUSINESS_AUDIT_KINDS["marketing-task-lead"].permission) @entry("marketing-task-lead")
  @Header("Cache-Control", "private, no-store")
  leads(@Req() r: AdminRequest, @Query() q: object) { return this.audit.list(r, "marketing-task-lead", q); }

  @Get("marketing-task/:id") @Permissions(BUSINESS_AUDIT_KINDS["marketing-task"].permission) @entry("marketing-task")
  @Header("Cache-Control", "private, no-store")
  marketingDetail(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.audit.detail(r, "marketing-task", id, q); }
  @Get("trade-document/:id") @Permissions(BUSINESS_AUDIT_KINDS["trade-document"].permission) @entry("trade-document")
  @Header("Cache-Control", "private, no-store")
  tradeDetail(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.audit.detail(r, "trade-document", id, q); }
  @Get("marketing-campaign/:id") @Permissions(BUSINESS_AUDIT_KINDS["marketing-campaign"].permission) @entry("marketing-campaign")
  @Header("Cache-Control", "private, no-store")
  campaignDetail(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.audit.detail(r, "marketing-campaign", id, q); }
  @Get("marketing-task-lead/:id") @Permissions(BUSINESS_AUDIT_KINDS["marketing-task-lead"].permission) @entry("marketing-task-lead")
  @Header("Cache-Control", "private, no-store")
  leadDetail(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.audit.detail(r, "marketing-task-lead", id, q); }
}
