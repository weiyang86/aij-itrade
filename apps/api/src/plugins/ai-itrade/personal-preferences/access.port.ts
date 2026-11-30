import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { PersonalPreferenceLanguage } from "./types";

export const ITRADE_PERSONAL_PREFERENCES_ACCESS = "ITRADE_PERSONAL_PREFERENCES_ACCESS";
export type PersonalPreferencesScope = Readonly<{
  tx: Prisma.TransactionClient;
  projectId: string;
  memberId: string;
  correlationId: string | null;
  /** Trusted C/project setting read inside this transaction; zh while unconfigured. */
  defaultBusinessLanguage: PersonalPreferenceLanguage;
}>;

/** Root composes the existing owners, not a second authentication implementation.
 * run opens ONE Prisma transaction, derives member from verified clientClaims, checks
 * ClientAuthService.assertSessionInTransaction + PluginRuntimeAccessService.projectId /
 * assertEnabledInTransaction BEFORE operation AND before returning/committing. Check
 * project identity is unchanged. Original session/member active locks remain held.
 * AuditLog writes made by operation use this SAME tx; any failure rolls it all back.
 * No Workspace/enterprise grant is required or conferred. Never trust request body IDs.
 */
export interface PersonalPreferencesAccess {
  run<T>(request: ClientRequest, action: "read" | "save",
    operation: (scope: PersonalPreferencesScope) => Promise<T>): Promise<T>;
}
