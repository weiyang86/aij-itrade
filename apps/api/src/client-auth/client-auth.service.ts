// Source ClientAuth login/createSession/Guard/rate-bucket mechanisms, adapted to AIJ owner.
import { BadRequestException, HttpException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Prisma } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { readApplicationEnvironment } from "../../../../scripts/runtime-environment.cjs";
import { PrismaService } from "../prisma/prisma.service";
import { ClientLoginDto } from "./dto";
import { CLIENT_JWT_SERVICE, CLIENT_SESSION_SECONDS, ClientClaims, hashClientContext } from "./client-auth.security";

const safeMember = { id: true, email: true, nickname: true } as const;
type LoginContext = { ip: string; userAgent: string; correlationId?: string };
@Injectable()
export class ClientAuthService {
  private readonly dummyHash = bcrypt.hash(randomBytes(32).toString("hex"), 12);
  private readonly rateSecret: string;
  constructor(private readonly prisma: PrismaService, @Inject(CLIENT_JWT_SERVICE) private readonly jwt: JwtService, private readonly config: ConfigService) {
    const secret = readApplicationEnvironment().CLIENT_AUTH_RATE_LIMIT_SECRET;
    if (!secret) throw new Error("CLIENT_AUTH_RATE_LIMIT_SECRET is required");
    this.rateSecret = secret;
  }
  private hash(scope: string, value: string) { return hashClientContext(this.rateSecret, this.config.getOrThrow("namespace"), scope, value); }
  private async ensureDatabase() { if (!(await this.prisma.readiness()).ready) throw new ServiceUnavailableException("Client authentication unavailable"); }
  private audit(tx: Prisma.TransactionClient, action: "login" | "login_failed" | "login_rate_limited", memberId: string | undefined, correlationId?: string) {
    return tx.auditLog.create({ data: { module: "client-auth", action, status: action === "login" ? "success" : "failed", resourceType: "member_auth", resourceId: memberId,
      path: "/api/client/auth/login", method: "POST", requestSummary: { correlationId: correlationId || "unavailable" } } });
  }
  // Atomic reservations bound concurrent guesses; no plaintext identity/IP in rate buckets.
  private reserve(email: string, ip: string) {
    return this.prisma.$transaction(async tx => {
      const now = new Date(), keys = [{ scope: "login_identity", keyHash: this.hash("login_identity", email), limit: 5 }, { scope: "login_ip", keyHash: this.hash("login_ip", ip), limit: 30 }];
      for (const key of [...keys].sort((a, b) => a.keyHash.localeCompare(b.keyHash))) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key.scope + ":" + key.keyHash}, 0))`;
      for (const key of keys) {
        const bucket = await tx.clientAuthRateBucket.findUnique({ where: { scope_keyHash: { scope: key.scope, keyHash: key.keyHash } } });
        if (bucket?.blockedUntil && bucket.blockedUntil > now) return false;
      }
      for (const key of keys) {
        const where = { scope_keyHash: { scope: key.scope, keyHash: key.keyHash } }, bucket = await tx.clientAuthRateBucket.findUnique({ where });
        const expired = !bucket || now.getTime() - bucket.windowStartedAt.getTime() >= 900000;
        const attemptCount = expired ? 1 : bucket.attemptCount + 1;
        const data = { attemptCount, windowStartedAt: expired ? now : bucket.windowStartedAt, lastAttemptAt: now, blockedUntil: attemptCount >= key.limit ? new Date(now.getTime() + 900000) : null, deletedAt: null };
        await tx.clientAuthRateBucket.upsert({ where, create: { scope: key.scope, keyHash: key.keyHash, ...data }, update: data });
      }
      return true;
    });
  }
  async login(dto: ClientLoginDto, context: LoginContext) {
    if (Buffer.byteLength(dto.password, "utf8") > 72) throw new BadRequestException("Invalid request");
    await this.ensureDatabase();
    try {
      if (!(await this.reserve(dto.email, context.ip))) {
        await this.prisma.$transaction(tx => this.audit(tx, "login_rate_limited", undefined, context.correlationId));
        throw new HttpException("Too many login attempts", 429);
      }
      const member = await this.prisma.memberUser.findFirst({ where: { email: { equals: dto.email, mode: "insensitive" }, status: "active", deletedAt: null }, select: { ...safeMember, passwordHash: true, tokenVersion: true } });
      if (!member?.passwordHash || !(await bcrypt.compare(dto.password, member.passwordHash || await this.dummyHash))) {
        // Always run a comparison for identities without a usable password.
        if (!member?.passwordHash) await bcrypt.compare(dto.password, await this.dummyHash);
        await this.prisma.$transaction(tx => this.audit(tx, "login_failed", member?.id, context.correlationId));
        throw new UnauthorizedException("Invalid credentials");
      }
      const now = new Date(), expiresAt = new Date(now.getTime() + CLIENT_SESSION_SECONDS * 1000);
      return await this.prisma.$transaction(async tx => {
        const changed = await tx.memberUser.updateMany({ where: { id: member.id, passwordHash: member.passwordHash, tokenVersion: member.tokenVersion, status: "active", deletedAt: null }, data: { lastLoginAt: now } });
        if (changed.count !== 1) throw new UnauthorizedException("Invalid credentials");
        const session = await tx.clientAuthSession.create({ data: { memberId: member.id, status: "active", deviceHash: this.hash("device", context.userAgent.slice(0, 2048)), deviceSummary: "Browser session",
          ipHash: this.hash("session_ip", context.ip), issuedAt: now, lastSeenAt: now, expiresAt }, select: { id: true } });
        // Sign before commit: a signing/audit failure must not leave a usable orphan session.
        const token = await this.jwt.signAsync({ sub: member.id, tokenKind: "client", projectId: this.config.getOrThrow("projectId"), environment: this.config.getOrThrow("environment"),
          tokenVersion: member.tokenVersion, sessionId: session.id }, { jwtid: randomUUID() });
        await this.audit(tx, "login", member.id, context.correlationId);
        await tx.clientAuthRateBucket.updateMany({ where: { scope: "login_identity", keyHash: this.hash("login_identity", dto.email) }, data: { attemptCount: 0, blockedUntil: null, windowStartedAt: now } });
        return { token, member: { id: member.id, email: member.email, nickname: member.nickname } };
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("Client authentication unavailable");
    }
  }
  async authenticate(claims: ClientClaims) {
    await this.ensureDatabase();
    try {
      return await this.prisma.$transaction(async tx => {
        // Synchronize with identity/password writes; tokenVersion and status are DB truth.
        await tx.$queryRaw`SELECT id FROM public.member_user WHERE id=${claims.sub} FOR SHARE`;
        const member = await tx.memberUser.findFirst({ where: { id: claims.sub, tokenVersion: claims.tokenVersion, status: "active", deletedAt: null }, select: safeMember });
        if (!member) throw new UnauthorizedException("Invalid client session");
        const updated = await tx.clientAuthSession.updateMany({ where: { id: claims.sessionId, memberId: member.id, status: "active", revokedAt: null, deletedAt: null, issuedAt: { lte: new Date() }, expiresAt: { gt: new Date() } }, data: { lastSeenAt: new Date() } });
        if (updated.count !== 1) throw new UnauthorizedException("Invalid client session");
        return member;
      });
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException("Client authentication unavailable");
    }
  }
}
