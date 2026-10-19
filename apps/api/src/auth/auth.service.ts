// Directed bcrypt + SysUser + last-login/audit adaptation; source provenance section 13.
import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import type { AdminPrincipal } from "./auth.types";
import { ADMIN_TOKEN_SECONDS } from "./auth.types";

const selectUser = { id: true, username: true, realName: true, isSuperAdmin: true } as const;
@Injectable()
export class AuthService {
  private readonly dummyHash = bcrypt.hash(randomBytes(32).toString("hex"), 12);
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly config: ConfigService) {}

  private async ensureDatabase() {
    if (!(await this.prisma.readiness()).ready) throw new ServiceUnavailableException("Authentication service unavailable");
  }
  async login(dto: LoginDto, correlationId?: string) {
    if (Buffer.byteLength(dto.password, "utf8") > 72) throw new BadRequestException("Invalid authentication request");
    await this.ensureDatabase();
    try {
      const user = await this.prisma.sysUser.findFirst({ where: { username: dto.username, status: "active", deletedAt: null }, select: { ...selectUser, passwordHash: true } });
      const passed = await bcrypt.compare(dto.password, user?.passwordHash ?? await this.dummyHash);
      if (!user || !passed) {
        await this.prisma.auditLog.create({ data: { module: "auth", action: "login_failed", status: "failed", resourceType: "admin-auth", userId: user?.id, resourceId: user?.id,
          path: "/api/auth/login", method: "POST", errorMessage: "invalid_credentials", requestSummary: { correlationId: correlationId || "unavailable" } } });
        throw new UnauthorizedException("Invalid credentials");
      }
      await this.prisma.$transaction(async tx => {
        const changed = await tx.sysUser.updateMany({ where: { id: user.id, status: "active", deletedAt: null, passwordHash: user.passwordHash }, data: { lastLoginAt: new Date() } });
        if (changed.count !== 1) throw new UnauthorizedException("Invalid credentials");
        await tx.auditLog.create({ data: { module: "auth", action: "login", status: "success", resourceType: "admin-auth", userId: user.id, resourceId: user.id,
          path: "/api/auth/login", method: "POST", requestSummary: { correlationId: correlationId || "unavailable" } } });
      });
      const accessToken = await this.jwt.signAsync({ sub: user.id, tokenKind: "admin", projectId: this.config.getOrThrow<string>("projectId"), environment: this.config.getOrThrow<string>("environment") }, { jwtid: randomUUID() });
      const principal: AdminPrincipal = { id: user.id, username: user.username, realName: user.realName, isSuperAdmin: user.isSuperAdmin };
      return { accessToken, tokenType: "Bearer", expiresIn: ADMIN_TOKEN_SECONDS, user: principal };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException("Authentication service unavailable");
    }
  }
  async authenticate(id: string): Promise<AdminPrincipal> {
    await this.ensureDatabase();
    try {
      const user = await this.prisma.sysUser.findFirst({ where: { id, status: "active", deletedAt: null }, select: selectUser });
      if (!user) throw new UnauthorizedException("Invalid administrator");
      return user;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException("Authentication service unavailable");
    }
  }
}
