import { Controller, Get, Header, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../auth/auth.types";
import { Permissions } from "../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "./ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "./ai-itrade.guards";
import { ITRADE_ADMIN_LEDGER_ENTRY } from "./admin-entry-audit";
import { BUSINESS_AUDIT_KINDS as kinds, BUSINESS_AUDIT_PERMISSION, PLATFORM_AUDIT_PERMISSION, type BusinessAuditKind } from "./enterprise-business-audit/contracts";
import { BUSINESS_AUDIT_EXPORT_PERMISSION, EnterpriseAuditExportService } from "./enterprise-audit-export";
const entry = (kind: BusinessAuditKind) => SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY,
  Object.freeze({ kind: kinds[kind].ownerKind, permission: kinds[kind].permission, action: "audit-export" }));

@Controller("admin/plugins/ai-itrade/business-audit")
@Permissions(PLATFORM_AUDIT_PERMISSION, BUSINESS_AUDIT_PERMISSION, BUSINESS_AUDIT_EXPORT_PERMISSION)
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class EnterpriseAuditExportController {
  constructor(private readonly exports: EnterpriseAuditExportService) {}
  @Header("Cache-Control", "private, no-store")
  @Get("marketing-task/export-directory") @Permissions(kinds["marketing-task"].permission) @entry("marketing-task")
  marketingDirectory(@Req() r: AdminRequest, @Query() q: object) { return this.exports.directory(r, "marketing-task", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("trade-document/export-directory") @Permissions(kinds["trade-document"].permission) @entry("trade-document")
  tradeDirectory(@Req() r: AdminRequest, @Query() q: object) { return this.exports.directory(r, "trade-document", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("marketing-campaign/export-directory") @Permissions(kinds["marketing-campaign"].permission) @entry("marketing-campaign")
  campaignDirectory(@Req() r: AdminRequest, @Query() q: object) { return this.exports.directory(r, "marketing-campaign", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("marketing-task-lead/export-directory") @Permissions(kinds["marketing-task-lead"].permission) @entry("marketing-task-lead")
  leadDirectory(@Req() r: AdminRequest, @Query() q: object) { return this.exports.directory(r, "marketing-task-lead", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("marketing-task/export") @Permissions(kinds["marketing-task"].permission) @entry("marketing-task")
  marketing(@Req() r: AdminRequest, @Query() q: object) { return this.exports.export(r, "marketing-task", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("trade-document/export") @Permissions(kinds["trade-document"].permission) @entry("trade-document")
  trade(@Req() r: AdminRequest, @Query() q: object) { return this.exports.export(r, "trade-document", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("marketing-campaign/export") @Permissions(kinds["marketing-campaign"].permission) @entry("marketing-campaign")
  campaign(@Req() r: AdminRequest, @Query() q: object) { return this.exports.export(r, "marketing-campaign", q); }
  @Header("Cache-Control", "private, no-store")
  @Get("marketing-task-lead/export") @Permissions(kinds["marketing-task-lead"].permission) @entry("marketing-task-lead")
  lead(@Req() r: AdminRequest, @Query() q: object) { return this.exports.export(r, "marketing-task-lead", q); }
}
