import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export type ClientAccountStatusInput = {
  memberId: string;
  namespace: string;
  target: "active" | "disabled";
  operatorId: string;
  correlationId?: string;
};

export type ClientAccountStatusResult = {
  memberId: string;
  status: "active" | "disabled";
  changed: boolean;
  revokedSessions: number;
};

const identityId = /^(?:c[a-z0-9]{24}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i;

function validateInput(input: ClientAccountStatusInput) {
  if (!input || typeof input.memberId !== "string" || !identityId.test(input.memberId)
    || typeof input.operatorId !== "string" || !identityId.test(input.operatorId)
    || typeof input.namespace !== "string" || !/^[A-Za-z0-9][A-Za-z0-9:._-]{0,199}$/.test(input.namespace)
    || (input.target !== "active" && input.target !== "disabled")
    || (input.correlationId !== undefined && (typeof input.correlationId !== "string"
      || !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(input.correlationId)))) {
    throw new BadRequestException("Invalid account status request");
  }
}

/** Private directory helper: the caller owns permission checks, administrator reauthentication and the transaction. */
export async function changeClientAccountStatusInTransaction(
  tx: Prisma.TransactionClient,
  input: ClientAccountStatusInput,
): Promise<ClientAccountStatusResult> {
  validateInput(input);
  const { memberId, namespace, target, operatorId, correlationId } = input;
  // Client login's member UPDATE takes the same row lock. Read status only after acquiring it.
  await tx.$queryRaw`SELECT id FROM public.member_user WHERE id=${memberId} FOR UPDATE`;
  const member = await tx.memberUser.findFirst({
    where: {
      id: memberId,
      deletedAt: null,
      OR: [
        { authSessions: { some: { namespace, deletedAt: null } } },
        { consentRecords: { some: { namespace, deletedAt: null } } },
        { authTokens: { some: { purpose: { in: [
          `client-email-verification:${namespace}`, `client-password-reset:${namespace}`,
        ] }, deletedAt: null } } },
      ],
    },
    select: { id: true, status: true, email: true, emailVerifiedAt: true },
  });
  if (!member) throw new NotFoundException("Client not found");
  if (member.status !== "active" && member.status !== "disabled") {
    throw new ConflictException("Client account status cannot be changed");
  }
  // Enabling is never a verification mechanism, including legacy username-only identities.
  if (target === "active" && (!member.email || member.emailVerifiedAt === null)) {
    throw new ConflictException("Client email verification is required");
  }

  const changed = member.status !== target;
  let revokedSessions = 0;
  if (changed) {
    await tx.memberUser.update({
      where: { id: member.id },
      data: target === "disabled"
        ? { status: "disabled", tokenVersion: { increment: 1 } }
        : { status: "active" },
    });
    if (target === "disabled") {
      const revoked = await tx.clientAuthSession.updateMany({
        where: { memberId: member.id, namespace, deletedAt: null, status: "active" },
        data: { status: "revoked", revokedAt: new Date(), revokeReason: "admin_account_disabled" },
      });
      revokedSessions = revoked.count;
    }
  }
  await tx.auditLog.create({ data: {
    module: "client-auth",
    action: target === "disabled" ? "admin_account_disabled" : "admin_account_enabled",
    status: "success",
    resourceType: "member_auth",
    resourceId: member.id,
    userId: operatorId,
    path: "/api/admin/clients/status",
    method: "PATCH",
    requestSummary: { correlationId: correlationId ?? "unavailable", fields: ["status"] },
  } });
  return { memberId: member.id, status: target, changed, revokedSessions };
}
