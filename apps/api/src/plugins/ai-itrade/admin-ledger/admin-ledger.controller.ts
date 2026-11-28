import { Controller, Get, Header, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { LEDGER_PERMISSION, type LedgerKind } from "./access.port";
import { AdminLedgerService } from "./admin-ledger.service";

/** Root must retain this metadata before guards/DTOs and audit rejection through F's original owner. */
export const ITRADE_ADMIN_LEDGER_ENTRY = "itrade:admin-ledger-entry";
const entry = (kind: LedgerKind, verb: "directory" | "list" | "read" | "audit") => SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY,
  Object.freeze({ kind, permission: LEDGER_PERMISSION[kind], action: `admin-ledger.${kind}.${verb}` }));

@Controller("plugins/ai-itrade/admin/ledger/marketing")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MarketingLedgerController {
  constructor(private readonly ledger: AdminLedgerService) {}
  @Get("enterprises") @Permissions(LEDGER_PERMISSION.marketing) @entry("marketing", "directory")
  @Header("Cache-Control", "private, no-store")
  directory(@Req() request: AdminRequest, @Query() query: object) { return this.ledger.directory(request, "marketing", query); }
  @Get() @Permissions(LEDGER_PERMISSION.marketing) @entry("marketing", "list")
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: AdminRequest, @Query() query: object) { return this.ledger.list(request, "marketing", query); }
  @Get(":recordId/audit") @Permissions(LEDGER_PERMISSION.marketing) @entry("marketing", "audit")
  @Header("Cache-Control", "private, no-store")
  audit(@Req() request: AdminRequest, @Param("recordId") id: string, @Query() query: object) { return this.ledger.audit(request, "marketing", id, query); }
  @Get(":recordId") @Permissions(LEDGER_PERMISSION.marketing) @entry("marketing", "read")
  @Header("Cache-Control", "private, no-store")
  detail(@Req() request: AdminRequest, @Param("recordId") id: string, @Query() query: object) { return this.ledger.detail(request, "marketing", id, query); }
}

@Controller("plugins/ai-itrade/admin/ledger/trade")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeLedgerController {
  constructor(private readonly ledger: AdminLedgerService) {}
  @Get("enterprises") @Permissions(LEDGER_PERMISSION.trade) @entry("trade", "directory")
  @Header("Cache-Control", "private, no-store")
  directory(@Req() request: AdminRequest, @Query() query: object) { return this.ledger.directory(request, "trade", query); }
  @Get() @Permissions(LEDGER_PERMISSION.trade) @entry("trade", "list")
  @Header("Cache-Control", "private, no-store")
  list(@Req() request: AdminRequest, @Query() query: object) { return this.ledger.list(request, "trade", query); }
  @Get(":recordId/audit") @Permissions(LEDGER_PERMISSION.trade) @entry("trade", "audit")
  @Header("Cache-Control", "private, no-store")
  audit(@Req() request: AdminRequest, @Param("recordId") id: string, @Query() query: object) { return this.ledger.audit(request, "trade", id, query); }
  @Get(":recordId") @Permissions(LEDGER_PERMISSION.trade) @entry("trade", "read")
  @Header("Cache-Control", "private, no-store")
  detail(@Req() request: AdminRequest, @Param("recordId") id: string, @Query() query: object) { return this.ledger.detail(request, "trade", id, query); }
}
