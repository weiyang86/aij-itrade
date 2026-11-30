/** Consumer contract transcribed from B16-A ca0251a6ffacc74ddf6386c6d37ad93830abb20a.
 * See producer-provenance.json for exact source/sample hashes. No cross-worktree imports. */
export type Page<T> = { items: T[]; total: number; page: number; pageSize: 20 };
export type Target = { sysUserId: string; displayName: string };
export type Enterprise = { enterpriseId: string; name: string; workspaceId: string; synthetic: boolean };
export type CreateRequest = { enterpriseId: string; targetSysUserId: string; reason: string; idempotencyKey: string };
export type DecisionRequest = { expectedRevision: number; idempotencyKey: string; decision: "approve" | "return"; reason: string };
export type AccessRequest = {
  id: string; enterpriseId: string; workspaceId: string; applicant: Target; target: Target;
  requestedMode: "read"; reason: string; state: "pending" | "approved" | "returned"; revision: number;
  createdAt: string; expiresAt: string;
  decision: null | { reviewer: Target; decision: "approve" | "return"; reason: string; decidedAt: string };
};
/** The unchanged original useAdmin.request owns /api, envelopes, Origin, CSRF and authentication. */
export type AdminRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type AccessReviewApi = {
  enterprises(page: number): Promise<Page<Enterprise>>;
  targets(enterpriseId: string, page: number): Promise<Page<Target>>;
  requests(enterpriseId: string, page: number): Promise<Page<AccessRequest>>;
  detail(enterpriseId: string, id: string): Promise<AccessRequest>;
  create(input: CreateRequest): Promise<AccessRequest>;
  decide(enterpriseId: string, id: string, input: DecisionRequest): Promise<AccessRequest>;
};
export type Authority = { sysUserId: string; canRequest: boolean; canReview: boolean;
  /** Optional explicit original view capability for view-only accounts; false always closes access. */
  canView?: boolean };
export type AdminAccessReviewProps = Authority & {
  api?: AccessReviewApi;
  /** Trusted original SysUser + session binding + all effective rights revision; never a role name.
   * Stable across same-session refresh; MUST change on identity/session/effective-right changes. */
  identityKey: string;
};
