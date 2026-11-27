import type { ITradeHostContext } from "@aij/contracts";
import type { EnterpriseRole } from "../enterprise-scope/types";

/** Local C1.1 adapter port, not a second source of membership or authorization. */
export interface EnterpriseSnapshot {
  readonly project: { readonly id: string; readonly name: string };
  readonly identity: { readonly id: string; readonly displayName: string };
  readonly session: { readonly active: boolean; readonly validFrom: number; readonly expiresAt: number };
  readonly homeEnterpriseId: string | null;
  readonly enterprises: readonly SnapshotEnterprise[];
  readonly memberships: readonly SnapshotMembership[];
  readonly records: readonly SnapshotRecord[];
}

export interface SnapshotEnterprise {
  readonly id: string;
  readonly projectId: string;
  readonly workspaceId: string;
  /** C1.1: read from the real ClientWorkspace, never an enterprise label or ID. */
  readonly workspaceName: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  readonly synthetic: boolean;
}

export interface SnapshotMembership {
  readonly enterpriseId: string;
  readonly workspaceId: string;
  readonly memberId: string;
  readonly roleCode: string;
  readonly permissions: readonly string[];
  readonly active: boolean;
}

export interface SnapshotRecord {
  readonly id: string;
  readonly projectId: string;
  readonly enterpriseId: string;
  readonly kind: string;
  readonly title: string;
  readonly sourceRef: string;
  readonly synthetic: boolean;
  readonly active: boolean;
  readonly ownerSubjectId: string;
  readonly assigneeSubjectIds: readonly string[];
}

/** JSON output shapes follow frozen C1; shared contracts remain coordinator-owned. */
export interface EnterpriseSummary {
  id: string;
  code: string;
  name: string;
  workspaceId: string;
  role: EnterpriseRole;
  rights: { view: boolean; operate: boolean; export: boolean };
  synthetic: boolean;
}

export interface EnterpriseDirectory {
  project: { id: string; name: string };
  identity: { id: string; displayName: string };
  homeEnterpriseId: string | null;
  enterprises: EnterpriseSummary[];
  correlationId: string | null;
}

export interface EnterpriseRecordSummary {
  id: string;
  enterpriseId: string;
  kind: string;
  title: string;
  sourceRef: string;
  synthetic: boolean;
  access: "own" | "assigned" | "enterprise";
}

export interface EnterpriseContext {
  host: ITradeHostContext;
  enterprise: EnterpriseSummary;
  records: EnterpriseRecordSummary[];
  correlationId: string | null;
}
