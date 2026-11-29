export type CollaborationMember = Readonly<{ memberId: string; displayName: string }>;
export type CollaborationAssignee = Readonly<{ memberId: string; displayName: string | null; createdAt: string; available: boolean }>;
export type CollaborationSnapshot = Readonly<{
  recordId: string; enterpriseId: string; revision: string;
  task: Readonly<{ title: string; revision: number }>;
  assignees: readonly CollaborationAssignee[]; changed: boolean;
}>;
export type CollaborationMembers = Readonly<{ recordId: string; enterpriseId: string; members: readonly CollaborationMember[] }>;
export type CollaborationMutation = Readonly<{ enterpriseId: string; expectedRevision: string }>;
export interface MarketingCollaborationApi {
  read(enterpriseId: string, recordId: string, signal?: AbortSignal): Promise<CollaborationSnapshot>;
  members(enterpriseId: string, recordId: string, signal?: AbortSignal): Promise<CollaborationMembers>;
  assign(recordId: string, memberId: string, body: CollaborationMutation, signal?: AbortSignal): Promise<CollaborationSnapshot>;
  revoke(recordId: string, memberId: string, body: CollaborationMutation, signal?: AbortSignal): Promise<CollaborationSnapshot>;
}
/** All three are required even for reading this management module. No grants originate in the UI. */
export type CollaborationPermissions = Readonly<{ view: boolean; operate: boolean; assign: boolean }>;
