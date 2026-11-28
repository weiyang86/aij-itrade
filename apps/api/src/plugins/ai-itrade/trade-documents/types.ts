import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";

/** Structural ports: the host owns the implementation, identity, transactions and audit. */
export interface BusinessScope {
  tx: Prisma.TransactionClient;
  projectId: string;
  enterpriseId: string;
  workspaceId: string;
  memberId: string;
  role: "admin" | "operator" | "user";
  recordVisibility: "enterprise" | "own-or-assigned";
  synthetic: boolean;
}
export interface BusinessAccess {
  run<T>(request: ClientRequest, action: "view" | "operate" | "export", selection: {
    enterpriseId: string; kind: "marketing-task" | "trade-document"; recordId?: string; create?: boolean; event: string;
  }, operation: (scope: BusinessScope) => Promise<T>): Promise<T>;
}
export interface FileDescriptor { id: string; originalName: string; mimeType: string; size: number; status: string }
export interface BusinessFiles {
  inspectForAttach(scope: BusinessScope, fileAssetId: string): Promise<FileDescriptor>;
  download(scope: BusinessScope, recordId: string, fileAssetId: string): Promise<{ bytes: Buffer; mimeType: string; originalName: string }>;
}
export type TradeStep = 1 | 2 | 3 | 4 | 5;
export type TradeDraft = {
  documentType: "contract" | "invoice" | "packing-list" | "customs" | "other";
  text: string;
  fields: { id: string; label: string; value: string; provenance: "manual" }[];
};
export interface TradeDocumentDto {
  id: string; enterpriseId: string; ownerMemberId: string; revision: number;
  sourceMode: "text" | "file"; file: FileDescriptor | null; draft: TradeDraft; step: TradeStep;
  createdAt: string; updatedAt: string; synthetic: boolean;
}
export interface TradeVersionDto { revision: number; draft: TradeDraft; step: TradeStep; actorMemberId: string; createdAt: string }
export interface CreateTradeDocumentDto { enterpriseId: string; sourceMode: "text" | "file"; fileAssetId?: string; draft: TradeDraft; step: TradeStep }
export interface UpdateTradeDocumentDto { enterpriseId: string; expectedRevision: number; draft: TradeDraft; step: TradeStep }
