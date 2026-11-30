import { CanActivate, Controller, ExecutionContext, Get, Header, Injectable, Param, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import type { AdminRequest } from "../../../auth/auth.types";
import { Permissions, PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ADMIN_LEDGER_ENTRY, rememberAdminEntry } from "../admin-entry-audit";
import { CAMPAIGN_LEADS_PERMISSION, type LedgerKind } from "./contracts";
import { AdminCampaignLeadsService } from "./admin-campaign-leads.service";
import { directoryKind } from "./dto";

const entry = (kind: LedgerKind, action: "list" | "detail" | "audit-read") => SetMetadata(ITRADE_ADMIN_LEDGER_ENTRY,
  Object.freeze({ kind, permission: CAMPAIGN_LEADS_PERMISSION[kind], action }));

/** Adapts the single kind-selected directory URL to the ORIGINAL static-AND guard per request.
 * No shared handler metadata is changed, and no union or inferred functional permission is used. */
@Injectable()
export class CampaignLeadsDirectoryGuard implements CanActivate {
  constructor(private readonly modules: ModuleRef) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest & { query?: Record<string, unknown> }>();
    // Invalid selection still authenticates first. Strict query validation follows the original guard.
    const kind = request.query?.kind === "lead" ? "lead" : "campaign";
    const permission = CAMPAIGN_LEADS_PERMISSION[kind], handler = () => undefined;
    Reflect.defineMetadata(PERMISSIONS_KEY, [permission], handler);
    rememberAdminEntry(request, { kind, permission, action: "directory" });
    const routed = new Proxy(context, { get(target, key) {
      if (key === "getHandler") return () => handler;
      const value: unknown = Reflect.get(target, key); return typeof value === "function" ? value.bind(target) : value;
    } });
    const result = await this.modules.get(ITradeAdminGuard, { strict: false }).canActivate(routed);
    directoryKind(request.query); return result;
  }
}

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

@Controller("admin/plugins/ai-itrade/campaign-leads")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, CampaignLeadsDirectoryGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class AdminCampaignLeadsDirectoryController {
  constructor(private readonly ledger: AdminCampaignLeadsService) {}
  @Get("enterprises") @Header("Cache-Control", "private, no-store")
  directory(@Req() r: AdminRequest, @Query() q: object) { return this.ledger.directory(r, q); }
}
