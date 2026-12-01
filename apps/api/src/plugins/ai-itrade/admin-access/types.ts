import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";

export const ITRADE_ADMIN_PERMISSIONS = Object.freeze({
  marketing: "plugin.ai-itrade.marketing-ledger.view",
  trade: "plugin.ai-itrade.trade-ledger.view",
  campaign: "plugin.ai-itrade.campaign-ledger.view",
  lead: "plugin.ai-itrade.lead-ledger.view",
} as const);
export const ITRADE_ADMIN_ACTIONS = Object.freeze(["directory", "list", "detail", "version", "audit-read", "audit-export"] as const);
export type ITradeAdminPermission = typeof ITRADE_ADMIN_PERMISSIONS[keyof typeof ITRADE_ADMIN_PERMISSIONS];
export type ITradeAdminAction = typeof ITRADE_ADMIN_ACTIONS[number];
export type ITradeAdminSelection = { enterpriseId: string; permission: string; action: string; recordId?: string };
export type ITradeAdminScope = Readonly<{
  tx: Prisma.TransactionClient; projectId: string; workspaceId: string; enterpriseId: string;
  actorSysUserId: string; correlationId: string;
}>;
export type ITradeAdminDirectory = { projectId: string; enterprises: { id: string; name: string; synthetic: boolean }[] };

/** A read grant plus the matching functional permission permits a safe enterprise ledger projection.
 * Member ownership stays on the original records; this port grants no mutation, export or file bytes.
 * The callback must use scope.tx, constrain every query to projectId/enterpriseId, and return only
 * its approved read DTO. No response streaming or other external side effect may occur before commit.
 */
export interface ITradeAdminBusinessAccessPort {
  run<T>(request: AdminRequest, selection: ITradeAdminSelection, operation: (scope: ITradeAdminScope) => Promise<T>): Promise<T>;
  directory(request: AdminRequest, permission: string): Promise<ITradeAdminDirectory>;
}
