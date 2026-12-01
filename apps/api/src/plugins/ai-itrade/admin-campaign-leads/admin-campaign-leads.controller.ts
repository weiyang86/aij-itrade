import { Controller, Get, Header, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ADMIN_LEDGER_ENTRY } from "../admin-entry-audit";
import { CAMPAIGN_LEADS_PERMISSION, type LedgerKind } from "./contracts";
import { AdminCampaignLeadsService } from "./admin-campaign-leads.service";

const entry = (kind: LedgerKind, action: "list" | "detail" | "audit-read") => SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY,
  Object.freeze({ kind, permission: CAMPAIGN_LEADS_PERMISSION[kind], action }));

@Controller("admin/plugins/ai-itrade/campaign-leads")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class AdminCampaignLeadsController {
  constructor(private readonly ledger: AdminCampaignLeadsService) {}
  @Get("campaigns") @Permissions(CAMPAIGN_LEADS_PERMISSION.campaign) @entry("campaign", "list")
  @Header("Cache-Control", "private, no-store")
  campaigns(@Req() r: AdminRequest, @Query() q: object) { return this.ledger.campaigns(r, q); }
  @Get("campaigns/:id") @Permissions(CAMPAIGN_LEADS_PERMISSION.campaign) @entry("campaign", "detail")
  @Header("Cache-Control", "private, no-store")
  campaign(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.ledger.campaign(r, id, q); }
  @Get("leads") @Permissions(CAMPAIGN_LEADS_PERMISSION.lead) @entry("lead", "list")
  @Header("Cache-Control", "private, no-store")
  leads(@Req() r: AdminRequest, @Query() q: object) { return this.ledger.leads(r, q); }
  @Get("leads/:id") @Permissions(CAMPAIGN_LEADS_PERMISSION.lead) @entry("lead", "detail")
  @Header("Cache-Control", "private, no-store")
  lead(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.ledger.lead(r, id, q); }
  @Get("campaigns/:id/audit") @Permissions(CAMPAIGN_LEADS_PERMISSION.campaign) @entry("campaign", "audit-read")
  @Header("Cache-Control", "private, no-store")
  campaignAudit(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.ledger.audit(r, "campaigns", id, q); }
  @Get("leads/:id/audit") @Permissions(CAMPAIGN_LEADS_PERMISSION.lead) @entry("lead", "audit-read")
  @Header("Cache-Control", "private, no-store")
  leadAudit(@Req() r: AdminRequest, @Param("id") id: string, @Query() q: object) { return this.ledger.audit(r, "leads", id, q); }
}

/** Static feature routes satisfy the original GLOBAL AdminAuthorizationGuard before local guards. */
@Controller("admin/plugins/ai-itrade/campaign-leads")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeAdminGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class AdminCampaignLeadsDirectoryController {
  constructor(private readonly ledger: AdminCampaignLeadsService) {}
  @Get("campaign-enterprises") @Permissions(CAMPAIGN_LEADS_PERMISSION.campaign) @entry("campaign", "list")
  @Header("Cache-Control", "private, no-store")
  campaigns(@Req() r: AdminRequest) { return this.ledger.directory(r, {kind: "campaign"}); }
  @Get("lead-enterprises") @Permissions(CAMPAIGN_LEADS_PERMISSION.lead) @entry("lead", "list")
  @Header("Cache-Control", "private, no-store")
  leads(@Req() r: AdminRequest) { return this.ledger.directory(r, {kind: "lead"}); }
}
