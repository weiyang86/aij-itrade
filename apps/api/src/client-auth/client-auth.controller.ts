import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Post, Req, Res, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { ClientAuthService } from "./client-auth.service";
import { ClientAuthGuard } from "./client-auth.guard";
import { clientCookieHeader, ClientRequest } from "./client-auth.security";
import { ClientLoginDto } from "./dto";

@Controller("client/auth")
export class ClientAuthController {
  constructor(private readonly auth: ClientAuthService, private readonly config: ConfigService) {}

  @Post("login") @HttpCode(200) @Header("Cache-Control", "no-store")
  async login(@Body(new ValidationPipe({ expectedType: ClientLoginDto, whitelist: true, forbidNonWhitelisted: true, transform: true })) body: object, @Req() request: ClientRequest, @Res({ passthrough: true }) response: ServerResponse) {
    // Login CSRF boundary; CORS alone does not reject a server-side write.
    if (request.headers.origin !== this.config.getOrThrow("webUrl") || request.headers["sec-fetch-site"] === "cross-site") throw new ForbiddenException("Invalid request origin");
    const result = await this.auth.login(body as ClientLoginDto, { ip: request.socket.remoteAddress || "unknown", userAgent: request.headers["user-agent"] || "unknown", correlationId: request.correlationId });
    response.setHeader("Set-Cookie", clientCookieHeader(this.config.getOrThrow("clientSessionCookie"), result.token, this.config.getOrThrow("nodeEnv") === "production"));
    return result.member;
  }

  @Get("me") @UseGuards(ClientAuthGuard) @Header("Cache-Control", "no-store")
  me(@Req() request: ClientRequest) { return request.client; }
}
