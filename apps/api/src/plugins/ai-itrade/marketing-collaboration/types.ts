export type CollaborationMember = Readonly<{ memberId: string; displayName: string }>;
export type CollaborationAssignee = Readonly<{
  memberId: string; displayName: string | null; createdAt: string; available: boolean;
}>;
export type CollaborationSnapshot = Readonly<{
  recordId: string; enterpriseId: string; revision: string;
  task: Readonly<{ title: string; revision: number }>;
  assignees: readonly CollaborationAssignee[];
  changed: boolean;
}>;
export type CollaborationMembers = Readonly<{ recordId: string; enterpriseId: string; members: readonly CollaborationMember[] }>;
