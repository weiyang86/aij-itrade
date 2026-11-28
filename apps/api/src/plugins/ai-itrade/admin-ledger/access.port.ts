import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";

/** Frozen B7-F/G boundary. Root binds the original Foundation grant owner; no fallback. */
export const ITRADE_ADMIN_BUSINESS_ACCESS = "ITRADE_ADMIN_BUSINESS_ACCESS";
export type AdminBusinessScope = {
  tx: Prisma.TransactionClient; projectId: string; workspaceId: string; enterpriseId: string;
  actorSysUserId: string; correlationId: string;
};
export interface AdminBusinessAccess {
  run<T>(request: AdminRequest, selection: {
    enterpriseId: string; permission: string; action: string; recordId?: string;
  }, operation: (scope: AdminBusinessScope) => Promise<T>): Promise<T>;
  directory(request: AdminRequest, permission: string): Promise<{
    projectId: string; enterprises: { id: string; name: string; synthetic: boolean }[];
  }>;
}
export type LedgerKind = "marketing" | "trade";
export const LEDGER_PERMISSION = {
  marketing: "plugin.ai-itrade.marketing-ledger.view",
  trade: "plugin.ai-itrade.trade-ledger.view",
} as const;
