import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { AuthService } from "../../auth/auth.service";
import type { AdminRequest } from "../../auth/auth.types";
import { ADMIN_TOKEN_SECONDS, adminAudience } from "../../auth/auth.types";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly auth: AuthService, private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const authorization = request.headers.authorization;
    if (typeof authorization !== "string" || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)) throw new UnauthorizedException("Invalid authorization");
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<Record<string, unknown>>(authorization.slice(7));
      const now = Math.floor(Date.now() / 1000);
      if (payload.tokenKind !== "admin" || payload.projectId !== this.config.getOrThrow("projectId") || payload.environment !== this.config.getOrThrow("environment") ||
          payload.iss !== this.config.getOrThrow("issuer") || payload.aud !== adminAudience(this.config.getOrThrow("namespace")) ||
          typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128 ||
          typeof payload.iat !== "number" || !Number.isInteger(payload.iat) || payload.iat > now + 5 || typeof payload.exp !== "number" || !Number.isInteger(payload.exp) ||
          payload.exp <= now || payload.exp <= payload.iat || payload.exp - payload.iat > ADMIN_TOKEN_SECONDS) throw new Error("Invalid scoped administrator claims");
      sub = payload.sub;
    } catch { throw new UnauthorizedException("Invalid authorization"); }
    request.user = await this.auth.authenticate(sub);
    return true;
  }
}
