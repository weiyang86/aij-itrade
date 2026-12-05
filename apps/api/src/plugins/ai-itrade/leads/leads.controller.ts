import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req, SetMetadata, Type, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import { CreateManualLeadDto, LeadActivityQueryDto, LeadListDto, SubmitLeadDto, UpdateLeadDto, leadInput } from "./leads.dto";
import type { PublicLeadRequest } from "./leads.ports";
import { LeadsService } from "./leads.service";
const strict = (expectedType: Type<object>) => ({ transform: (input: unknown) => leadInput(expectedType, input) });

@Controller("client/plugins/ai-itrade/leads")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class LeadsController {
  constructor(private readonly leads: LeadsService, private readonly config: ConfigService) {}
  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.lead-create" })
  create(@Req() request: ClientRequest, @Body(strict(CreateManualLeadDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl")); return this.leads.createManual(request, body);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.lead-list" })
  list(@Req() r: ClientRequest, @Query(strict(LeadListDto)) q: object) { return this.leads.list(r, q); }
  // Static route must precede :id; export remains a standard JSON envelope with no attachment headers.
  @Get("export") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "export", event: "marketing-task.lead-export" })
  export(@Req() r: ClientRequest, @Query(strict(LeadActivityQueryDto)) q: object) { return this.leads.export(r, q); }
  @Get(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.lead-read" })
  detail(@Req() r: ClientRequest, @Param("id") id: string, @Query(strict(MarketingEnterpriseQueryDto)) q: object) { return this.leads.detail(r, id, q); }
  @Patch(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.lead-update" })
  update(@Req() r: ClientRequest, @Param("id") id: string, @Body(strict(UpdateLeadDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.leads.update(r, id, b);
  }
}

/** Anonymous public entry; never cast to ClientRequest or mint a ClientMember. B port owns public lifecycle and transaction. */
@Controller("public/plugins/ai-itrade/campaigns")
@UseFilters(ITradeExceptionFilter)
export class PublicLeadsController {
  constructor(private readonly leads: LeadsService) {}
  @Post(":slug/leads") @Header("Cache-Control", "no-store")
  submit(@Req() r: PublicLeadRequest, @Param("slug") slug: string, @Body(strict(SubmitLeadDto)) b: object) { return this.leads.submit(r, slug, b); }
}
