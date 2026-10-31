import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { CLIENT_DIRECTORY_READ_PERMISSION } from "../../../../scripts/client-directory-policy.cjs";
import { ManagementAccessService } from "../rbac/management-access.service";
import { PermissionsService } from "../rbac/permissions.service";
import { PrismaService } from "../prisma/prisma.service";
import { AdminClientDirectoryQueryDto } from "./admin-client-directory.dto";

type LatestConsent = { memberId: string; consentType: string; granted: boolean; textVersion: string; capturedAt: Date };
const memberSelect = { id: true, email: true, nickname: true, status: true, emailVerifiedAt: true, createdAt: true, lastLoginAt: true } as const;
const maskEmail = (value: string | null) => {
  if (!value) return null;
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return "[REDACTED]";
  const local = value.slice(0, at);
  return (local.length < 3 ? local[0] : local.slice(0, 2)) + "***@" + value.slice(at + 1);
};

@Injectable()
export class AdminClientDirectoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ManagementAccessService,
    private readonly permissions: PermissionsService,
    private readonly config: ConfigService
  ) {}

  list(query: AdminClientDirectoryQueryDto, operatorId: string) {
    const namespace = this.config.getOrThrow<string>("namespace");
    const verificationPurpose = "client-email-verification:" + namespace;
    const resetPurpose = "client-password-reset:" + namespace;
    const q = query.q?.trim();
    const filters: Prisma.MemberUserWhereInput[] = [];
    if (query.status) filters.push({ status: query.status });
    if (q) filters.push({ OR: [
      { nickname: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } }
    ] });
    const where: Prisma.MemberUserWhereInput = {
      deletedAt: null,
      AND: [
        { OR: [
          { authSessions: { some: { namespace, deletedAt: null } } },
          { authTokens: { some: { purpose: { in: [verificationPurpose, resetPurpose] }, deletedAt: null } } },
          { consentRecords: { some: { namespace, deletedAt: null } } }
        ] },
        ...filters
      ]
    };
    const page = query.page ?? 1, pageSize = query.pageSize ?? 20;
    return this.access.database(() => this.prisma.$transaction(async tx => {
      await this.permissions.authorizeInTransaction(tx, operatorId, [CLIENT_DIRECTORY_READ_PERMISSION]);
      const [members, total] = await Promise.all([
        tx.memberUser.findMany({ where, select: memberSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
        tx.memberUser.count({ where })
      ]);
      const ids = members.map(member => member.id);
      if (!ids.length) return { items: [], total, page, pageSize };
      const now = new Date();
      const [sessions, latestConsents] = await Promise.all([
        tx.clientAuthSession.groupBy({
          by: ["memberId"],
          where: { namespace, memberId: { in: ids }, status: "active", revokedAt: null, deletedAt: null, expiresAt: { gt: now } },
          _count: { _all: true }
        }),
        tx.$queryRaw<LatestConsent[]>`
          SELECT DISTINCT ON (member_id)
            member_id AS "memberId", consent_type AS "consentType", granted,
            text_version AS "textVersion", (captured_at AT TIME ZONE 'UTC') AS "capturedAt"
          FROM public.client_consent_record
          WHERE namespace = ${namespace} AND member_id = ANY(${ids}::text[]) AND deleted_at IS NULL
          ORDER BY member_id, captured_at DESC, id DESC
        `
      ]);
      const sessionCounts = new Map(sessions.map(row => [row.memberId, row._count._all]));
      const consentByMember = new Map(latestConsents.map(row => [row.memberId, {
        type: row.consentType, granted: row.granted, version: row.textVersion, capturedAt: row.capturedAt
      }]));
      return {
        items: members.map(member => ({
          id: member.id,
          nickname: member.nickname,
          emailMasked: maskEmail(member.email),
          status: member.status,
          emailVerified: member.emailVerifiedAt !== null,
          createdAt: member.createdAt,
          lastLoginAt: member.lastLoginAt,
          activeSessionCount: sessionCounts.get(member.id) ?? 0,
          latestConsent: consentByMember.get(member.id) ?? null
        })),
        total,
        page,
        pageSize
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 2000, timeout: 5000 }));
  }
}
