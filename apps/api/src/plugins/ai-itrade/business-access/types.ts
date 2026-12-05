import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";

export type BusinessAction = "view" | "operate" | "export";
export type BusinessSelection = {
  enterpriseId: string;
  kind: "marketing-task" | "trade-document" | "business-question" | "enterprise-knowledge";
  recordId?: string;
  /** Fixed campaign child selectors only. The original gate resolves the parent in its transaction. */
  campaignId?: string;
  /** Lead child is resolved to its original marketing parent in this transaction. */
  leadId?: string;
  create?: boolean;
  /** Fixed by the server-side business method, never copied from an HTTP body. */
  event: string;
};
export type BusinessScope = {
  tx: Prisma.TransactionClient;
  projectId: string;
  enterpriseId: string;
  workspaceId: string;
  memberId: string;
  role: "admin" | "operator" | "user";
  recordVisibility: "enterprise" | "own-or-assigned";
  synthetic: boolean;
  recordId?: string;
  assignAuthorized?: boolean;
};
export interface BusinessAccessPort {
  run<T>(request: ClientRequest, action: BusinessAction, selection: BusinessSelection,
    operation: (scope: BusinessScope) => Promise<T>): Promise<T>;
}
