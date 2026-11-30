import type { AdminWorkspaceGrant, Prisma } from "@prisma/client";
import { ForbiddenException } from "@nestjs/common";
/** Specific host-policy refusal, audited by the original owner after rollback. */
export class ReviewedGrantRequired extends ForbiddenException {
  constructor() { super("Reviewed enterprise access required"); }
}
import type { AdminSessionClaims } from "../auth/auth.types";

/** A composition policy supplements the original grant owner; it owns no grants or identities.
 * The iTrade host binds it to its live protected review transaction, never HTTP-supplied proof. */
export type AdminGrantMutationContext = Readonly<{
  projectId: string; namespace: string; workspaceId: string; targetSysUserId: string; claims: AdminSessionClaims; correlationId: string;
}>;
export interface AdminWorkspaceGrantMutationPolicy {
  assertDirectUpdate(tx: Prisma.TransactionClient, context: AdminGrantMutationContext,
    before: AdminWorkspaceGrant | null, mode: "read" | "manage" | null): Promise<void>;
  assertReviewedRead(tx: Prisma.TransactionClient, context: AdminGrantMutationContext): Promise<void>;
}
