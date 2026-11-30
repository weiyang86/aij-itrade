import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";

export const ENTERPRISE_LEDGER_ACCESS = "ITRADE_ENTERPRISE_LEDGER_ACCESS";
export const ENTERPRISE_LEDGER_PERMISSION = "plugin.ai-itrade.enterprise-ledger.view";
export type EnterpriseLedgerAction = "directory" | "enterprise" | "members";
export type DirectoryScope = Readonly<{
  tx: Prisma.TransactionClient; projectId: string; actorSysUserId: string; correlationId: string;
  /** Resolved only with the original AdminWorkspaceAccessService.scope, including for SuperAdmin. */
  workspaceIds: readonly string[];
}>;
export type EnterpriseScope = Readonly<Omit<DirectoryScope, "workspaceIds"> & { workspaceId: string; enterpriseId: string }>;

/** Root binds the original Foundation grant/session/RBAC and PluginRuntimeAccess owners.
 * All callbacks and successful AuditLog writes share the original transaction. Recheck the
 * original session, permission, current grant, plugin and enterprise mapping before return.
 * A callback must use scope.tx and must not stream or perform external side effects.
 * This port has no export, mutation, member impersonation or marketing/trade permission fallback.
 */
export interface EnterpriseLedgerAccessPort {
  directory<T>(request: AdminRequest, operation: (scope: DirectoryScope) => Promise<T>): Promise<T>;
  run<T>(request: AdminRequest, selection: { enterpriseId: string; action: "enterprise" | "members" },
    operation: (scope: EnterpriseScope) => Promise<T>): Promise<T>;
  auditEntryRejection(request: AdminRequest, action: EnterpriseLedgerAction): Promise<void>;
}
