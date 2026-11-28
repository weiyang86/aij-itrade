import { Body, Controller, ForbiddenException, Get, Header, Inject, Param, Patch, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ClientAuthGuard } from "../../../client-auth/client-auth.guard";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { InAppInboxService } from "./in-app-inbox.service";
import { emptyInAppDto } from "./in-app.validation";

@Controller("client/notifications/in-app")
@UseGuards(ClientAuthGuard)
export class InAppInboxController {
  constructor(@Inject(InAppInboxService) private readonly inbox: InAppInboxService, private readonly config: ConfigService) {}
  private claims(request: ClientRequest) {
    if (!request.client?.id || !request.clientClaims || request.client.id !== request.clientClaims.sub) throw new UnauthorizedException("Invalid client session");
    return request.clientClaims;
  }
  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Query() query: unknown, @Req() request: ClientRequest) {
    return this.inbox.list(this.claims(request), query, request.correlationId);
  }
  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  get(@Param("id") id: string, @Query() query: unknown, @Req() request: ClientRequest) {
    emptyInAppDto(query);
    return this.inbox.get(this.claims(request), id, request.correlationId);
  }
  @Patch(":id/read")
  @Header("Cache-Control", "private, no-store")
  read(@Param("id") id: string, @Query() query: unknown, @Body() body: unknown, @Req() request: ClientRequest) {
    if (request.headers.origin !== this.config.getOrThrow("webUrl") || request.headers["sec-fetch-site"] === "cross-site") throw new ForbiddenException("Invalid request origin");
    emptyInAppDto(query);
    emptyInAppDto(body);
    return this.inbox.markRead(this.claims(request), id, request.correlationId);
  }
}
