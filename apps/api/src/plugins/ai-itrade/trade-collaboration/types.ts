import type { CollaborationSnapshot as MarketingSnapshot } from "../marketing-collaboration/types";
export type { CollaborationMember, CollaborationMembers, CollaborationAssignee } from "../marketing-collaboration/types";
export type CollaborationSnapshot = Omit<MarketingSnapshot, "task"> & Readonly<{ document: MarketingSnapshot["task"] }>;
