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
  handoverRead?(enterpriseId: string,recordId: string,signal?: AbortSignal): Promise<HandoverSnapshot>;
  handoverMembers?(enterpriseId: string,recordId: string,signal?: AbortSignal): Promise<HandoverMembers>;
  handoverConfirm?(recordId: string,body: { enterpriseId: string; memberId: string; expectedRevision: number },signal?: AbortSignal): Promise<HandoverSnapshot>;
  read(enterpriseId: string, recordId: string, signal?: AbortSignal): Promise<CollaborationSnapshot>;
  members(enterpriseId: string, recordId: string, signal?: AbortSignal): Promise<CollaborationMembers>;
  assign(recordId: string, memberId: string, body: CollaborationMutation, signal?: AbortSignal): Promise<CollaborationSnapshot>;
  revoke(recordId: string, memberId: string, body: CollaborationMutation, signal?: AbortSignal): Promise<CollaborationSnapshot>;
}
export type HandoverMember = { memberId: string; displayName: string | null };
export type HandoverMembers = { recordId: string; enterpriseId: string; members: HandoverMember[] };
export type HandoverSnapshot = {
  recordId: string; enterpriseId: string; title: string; revision: number; creator: HandoverMember; responsible: HandoverMember; canHandover: boolean;
  history: { fromMemberId: string; toMemberId: string; actorMemberId: string; revision: number; createdAt: string }[];
};
/** All three are required even for reading this management module. No grants originate in the UI. */
export type CollaborationPermissions = Readonly<{ view: boolean; operate: boolean; assign: boolean }>;
