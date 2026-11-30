import { Body, Controller, Delete, Get, Header, Param, Put, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CollaborationMutationDto, CollaborationQueryDto, collaborationInput } from "./collaboration.dto";
import { TradeCollaborationService } from "./collaboration.service";

const strict = <T extends CollaborationQueryDto>(expectedType: new () => T) => ({ transform: (input: unknown) => collaborationInput(expectedType, input) });
@Controller("client/plugins/ai-itrade/trade-documents/:recordId/collaboration")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class TradeCollaborationController {
  constructor(private readonly service: TradeCollaborationService, private readonly config: ConfigService) {}
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.collaboration-read" })
  read(@Req() r: ClientRequest, @Param("recordId") id: string, @Query(strict(CollaborationQueryDto)) q: object) { return this.service.read(r, id, q); }
  @Get("members") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "view", event: "trade-document.collaboration-members" })
  members(@Req() r: ClientRequest, @Param("recordId") id: string, @Query(strict(CollaborationQueryDto)) q: object) { return this.service.members(r, id, q); }
  @Put("members/:memberId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.collaboration-assign" })
  assign(@Req() r: ClientRequest, @Param("recordId") id: string, @Param("memberId") member: string, @Body(strict(CollaborationMutationDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.assign(r, id, member, b);
  }
  @Delete("members/:memberId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "trade-document", action: "operate", event: "trade-document.collaboration-revoke" })
  revoke(@Req() r: ClientRequest, @Param("recordId") id: string, @Param("memberId") member: string, @Body(strict(CollaborationMutationDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.revoke(r, id, member, b);
  }
}
