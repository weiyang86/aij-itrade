/** Local policy vocabulary; these are not AIJ role IDs or registered permission codes. */
export type EnterpriseRole = "admin" | "operator" | "user";
export type EnterpriseAction = "view" | "operate" | "export";

/** Unix epoch milliseconds. The interval is [validFrom, expiresAt). */
export interface EffectiveFact {
  readonly active: boolean;
  readonly validFrom: number;
  readonly expiresAt: number;
}

export interface VerifiedProjectSession extends EffectiveFact {
  readonly subjectId: string;
  readonly projectId: string;
  readonly role: EnterpriseRole;
}

/** A real, server-resolved enterprise association, never a Workspace membership. */
export interface EnterpriseMembership extends EffectiveFact {
  readonly subjectId: string;
  readonly projectId: string;
  readonly enterpriseId: string;
}

export interface EnterpriseFact extends EffectiveFact {
  readonly projectId: string;
  readonly enterpriseId: string;
}

export interface EffectiveEnterpriseGrant extends EffectiveFact {
  readonly subjectId: string;
  readonly projectId: string;
  readonly enterpriseId: string;
  /** Explicit independent actions; no action implies another. Empty means no rights. */
  readonly actions: readonly EnterpriseAction[];
}

/** Loaded by the server for the requested record, including explicit assignments. */
export interface EnterpriseRecordScope {
  readonly recordId: string;
  readonly projectId: string;
  readonly enterpriseId: string;
  readonly ownerSubjectId?: string;
  readonly assigneeSubjectIds?: readonly string[];
}

/**
 * All facts must come from trusted server sources. This type cannot verify a token,
 * prove provenance, or map AIJ identities/Workspaces to business enterprises.
 * The caller must revalidate these facts for each operation before using a decision.
 */
export interface ServerVerifiedEnterpriseContext {
  /** The actual server-configured project, not a project selected by the client. */
  readonly projectId: string;
  readonly session: VerifiedProjectSession;
  /** One explicitly resolved current/home enterprise membership; required for all roles. */
  readonly membership: EnterpriseMembership;
  readonly enterprises: readonly EnterpriseFact[];
  /** At most one effective grant fact per enterprise; duplicates are rejected, never merged. */
  readonly grants: readonly EffectiveEnterpriseGrant[];
  readonly record?: EnterpriseRecordScope;
}

/** Client selection only. No role, membership, grant, owner or assignment is trusted here. */
export interface EnterpriseScopeRequest {
  readonly projectId: string;
  readonly enterpriseId: string;
  readonly action: EnterpriseAction;
  readonly recordId?: string;
}

/** Local diagnostic reasons, not API error codes or RBAC permissions. */
export type EnterpriseScopeDenial =
  | "INVALID_INPUT"
  | "SCOPE_REQUIRED"
  | "PROJECT_MISMATCH"
  | "IDENTITY_MISMATCH"
  | "SESSION_INACTIVE"
  | "MEMBERSHIP_INACTIVE"
  | "ENTERPRISE_UNAVAILABLE"
  | "ENTERPRISE_NOT_GRANTED"
  | "GRANT_INACTIVE"
  | "MEMBERSHIP_SCOPE_MISMATCH"
  | "ACTION_NOT_GRANTED"
  | "RECORD_SCOPE_REQUIRED"
  | "RECORD_SCOPE_MISMATCH"
  | "RECORD_NOT_ASSIGNED";

export type EnterpriseScopeDecision =
  | { readonly allowed: false; readonly reason: EnterpriseScopeDenial }
  | {
      readonly allowed: true;
      readonly scope: EnterpriseScopeRequest;
    };
