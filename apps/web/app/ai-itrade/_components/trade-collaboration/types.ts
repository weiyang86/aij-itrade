import type { CollaborationSnapshot as MarketingSnapshot, MarketingCollaborationApi } from "../marketing-collaboration/types";
export type { CollaborationMember, CollaborationMembers, CollaborationAssignee, CollaborationPermissions, CollaborationMutation } from "../marketing-collaboration/types";
export type CollaborationSnapshot = Omit<MarketingSnapshot, "task"> & Readonly<{ document: MarketingSnapshot["task"] }>;
export interface TradeCollaborationApi extends Omit<MarketingCollaborationApi, "read" | "assign" | "revoke"> {
  read(enterpriseId: string, recordId: string, signal?: AbortSignal): Promise<CollaborationSnapshot>;
  assign(recordId: string, memberId: string, body: Parameters<MarketingCollaborationApi["assign"]>[2], signal?: AbortSignal): Promise<CollaborationSnapshot>;
  revoke(recordId: string, memberId: string, body: Parameters<MarketingCollaborationApi["revoke"]>[2], signal?: AbortSignal): Promise<CollaborationSnapshot>;
}
