export type LedgerRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type Page<T> = { items: T[]; total: number; page: number; pageSize: 20 };
export type EnterpriseItem = { id: string; projectId: string; workspaceId: string; code: string; name: string;
  workspaceName: string; synthetic: boolean; status: "active"; currentMemberCount: number; canExport: false;
  createdAt: string; updatedAt: string };
export type MemberItem = { memberId: string; displayName: string; accountCode: string; accountStatus: string;
  membershipStatus: "active"; synthetic: null; joinedAt: string; accountCreatedAt: string; lastLoginAt: string | null };
export type LedgerLinks = { accountHref: string | null; marketingHref: string | null; tradeHref: string | null; auditHref: string | null };
export type EnterpriseLedgerProps = {
  request: LedgerRequest;
  /** Must change synchronously on SysUser, session or effective permission changes. Never use a Client identity. */
  identityKey: string;
  allowed: boolean;
  links?: (selection: { enterpriseId: string; memberId: string | null }) => LedgerLinks;
};
