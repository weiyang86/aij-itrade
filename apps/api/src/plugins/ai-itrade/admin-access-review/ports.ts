import type { Prisma } from "@prisma/client";
import type { AdminRequest, AdminSessionClaims } from "../../../auth/auth.types";
import type { Page, PageQuery, TargetItem } from "./dto";

export const ADMIN_ACCESS_REVIEW_ACCESS = "ITRADE_ADMIN_ACCESS_REVIEW_ACCESS";
export const ADMIN_ACCESS_REVIEW_GRANTS = "ITRADE_ADMIN_ACCESS_REVIEW_GRANTS";
export type ReviewEvent = "targets" | "create" | "list" | "detail" | "decision";
export type ReviewDirectoryScope = Readonly<{
  tx: Prisma.TransactionClient; projectId: string; namespace: string;
  actorSysUserId: string; actorSession: Readonly<AdminSessionClaims>;
  permissions: readonly string[]; correlationId: string;
  /** Only original explicit current manage grants; never SuperAdmin fallback. */
  workspaceIds: readonly string[];
}>;
export type ReviewScope = Readonly<Omit<ReviewDirectoryScope, "workspaceIds"> & {
  enterpriseId: string; workspaceId: string;
  actorSessionExpiresAt: Date;
  /** Original owner's exact current applicant authority fingerprint, not a role name. */
  actorAuthorityFingerprint: string;
  /** Register source checks that root awaits after callback AND after success audit,
   * immediately before original final clock-based session check/commit. */
  registerFinalCheck(check: () => Promise<void>): void;
}>;
export type ApplicantReference = Readonly<{
  sysUserId: string; sessionId: string; tokenVersion: number; transport: "cookie" | "bearer";
  authorityFingerprint: string;
}>;
export type TargetGrantSnapshot = Readonly<{
  target: TargetItem;
  /** SHA-256 exact original target state and original grant state/history respectively. */
  targetFingerprint: string; grantFingerprint: string | null;
  grant: { kind: "never-granted" } | {
    kind: "existing"; id: string; mode: string; status: string; deleted: boolean;
  };
}>;
export type AppliedReadGrant = Readonly<{ grantId: string; fingerprint: string }>;

/** Root binds original session/RBAC/project/plugin/Workspace owners. Every event, including
 * reads and empty directories, requires registered explicit RBAC. run also requires current
 * explicit manage Workspace grant and original grant-manage ability, before/after callback.
 * Root owns original locks, original success/failure AuditLog and final clock session check.
 * All callbacks, grant operations and metadata use this ONE original transaction. No nested
 * transaction, response streaming, external effects, session or audit implementation here.
 */
export interface AdminAccessReviewAccessPort {
  directory<T>(request: AdminRequest, operation: (scope: ReviewDirectoryScope) => Promise<T>): Promise<T>;
  run<T>(request: AdminRequest, event: ReviewEvent, selection: { enterpriseId: string; requestId?: string },
    operation: (scope: ReviewScope) => Promise<T>): Promise<T>;
}

/** ORIGINAL public.admin_workspace_grant owner only. snapshot must include any historical
 * revoked/deleted/disabled row: it MUST NOT report such a target as never-granted. Hard-delete
 * history must remain detectable by original owner policy/history. Lock exact scope + target
 * with the same serialization protocol used by all direct grant writers. No new grant table.
 */
export interface AdminAccessReviewGrantPort {
  targets(scope: ReviewScope, query: PageQuery): Promise<Page<TargetItem>>;
  snapshot(scope: ReviewScope, targetSysUserId: string): Promise<TargetGrantSnapshot>;
  /** Original auth.assertSessionInTransaction + original RBAC/grant checks for applicant,
   * including revocation/expiry/tokenVersion/namespace/transport; changed authority fails
   * closed (409 or original 401/403/404). Called for approve, return and exact replay. */
  assertApplicantCurrent(scope: ReviewScope, applicant: ApplicantReference): Promise<void>;
  /** Recheck expected snapshot under ORIGINAL lock, create ONLY previously-ungranted read,
   * return exact new original grant fingerprint; no upsert/restore/elevation. */
  applyRead(scope: ReviewScope, targetSysUserId: string,
    expected: { targetFingerprint: string; grantFingerprint: string | null }): Promise<AppliedReadGrant>;
}
