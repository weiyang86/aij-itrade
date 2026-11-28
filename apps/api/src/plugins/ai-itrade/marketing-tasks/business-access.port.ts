import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";

/** Structural port only. The shared A implementation owns authorization and AuditLog. */
export const ITRADE_BUSINESS_ACCESS = "ITRADE_BUSINESS_ACCESS";
export type BusinessScope = {
  tx: Prisma.TransactionClient;
  projectId: string;
  enterpriseId: string;
  workspaceId: string;
  memberId: string;
  role: "admin" | "operator" | "user";
  recordVisibility: "enterprise" | "own-or-assigned";
  synthetic: boolean;
};
export interface ITradeBusinessAccess {
  run<T>(request: ClientRequest, action: "view" | "operate" | "export", selection: {
    enterpriseId: string;
    kind: "marketing-task" | "trade-document";
    recordId?: string;
    create?: boolean;
    event: string;
  }, operation: (scope: BusinessScope) => Promise<T>): Promise<T>;
}
