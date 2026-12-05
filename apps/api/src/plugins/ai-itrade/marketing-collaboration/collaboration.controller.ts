import { Body, Controller, Delete, Get, Header, Param, Post, Put, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CollaborationMutationDto, CollaborationQueryDto, HandoverMutationDto, collaborationInput } from "./collaboration.dto";
import { MarketingCollaborationService } from "./collaboration.service";

const strict = <T extends CollaborationQueryDto>(expectedType: new () => T) => ({ transform: (input: unknown) => collaborationInput(expectedType, input) });
@Controller("client/plugins/ai-itrade/marketing-tasks/:recordId/collaboration")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class MarketingCollaborationController {
  constructor(private readonly service: MarketingCollaborationService, private readonly config: ConfigService) {}
  @Get("handover") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.handover-read" })
  handoverRead(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Query(strict(CollaborationQueryDto)) query: object) {
    return this.service.handoverRead(request, recordId, query);
  }
  @Get("handover/members") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.handover-members" })
  handoverMembers(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Query(strict(CollaborationQueryDto)) query: object) {
    return this.service.handoverMembers(request, recordId, query);
  }
  @Post("handover") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.handover-confirm" })
  handoverConfirm(@Req() request: ClientRequest, @Param("recordId") recordId: string, @Body(strict(HandoverMutationDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl")); return this.service.handoverConfirm(request, recordId, body);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.collaboration-read" })
  read(@Req() r: ClientRequest, @Param("recordId") id: string, @Query(strict(CollaborationQueryDto)) q: object) { return this.service.read(r, id, q); }
  @Get("members") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "view", event: "marketing-task.collaboration-members" })
  members(@Req() r: ClientRequest, @Param("recordId") id: string, @Query(strict(CollaborationQueryDto)) q: object) { return this.service.members(r, id, q); }
  @Put("members/:memberId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.collaboration-assign" })
  assign(@Req() r: ClientRequest, @Param("recordId") id: string, @Param("memberId") member: string, @Body(strict(CollaborationMutationDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.assign(r, id, member, b);
  }
  @Delete("members/:memberId") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "marketing-task", action: "operate", event: "marketing-task.collaboration-revoke" })
  revoke(@Req() r: ClientRequest, @Param("recordId") id: string, @Param("memberId") member: string, @Body(strict(CollaborationMutationDto)) b: object) {
    requireBrowserOrigin(r, this.config.getOrThrow<string>("webUrl")); return this.service.revoke(r, id, member, b);
  }
}
