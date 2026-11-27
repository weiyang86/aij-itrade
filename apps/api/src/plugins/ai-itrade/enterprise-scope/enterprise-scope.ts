import type {
  EffectiveFact, EnterpriseAction, EnterpriseFact, EnterpriseMembership,
  EnterpriseRecordScope, EnterpriseScopeDecision, EnterpriseScopeDenial,
  EnterpriseScopeRequest, EffectiveEnterpriseGrant, ServerVerifiedEnterpriseContext,
  VerifiedProjectSession,
} from "./types";

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}

function timestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function action(value: unknown): value is EnterpriseAction {
  return value === "view" || value === "operate" || value === "export";
}

function effectiveFact(value: unknown): value is EffectiveFact & Record<string, unknown> {
  return object(value) && typeof value.active === "boolean"
    && timestamp(value.validFrom) && timestamp(value.expiresAt) && value.validFrom < value.expiresAt;
}

function session(value: unknown): value is VerifiedProjectSession {
  return effectiveFact(value) && id(value.subjectId) && id(value.projectId)
    && (value.role === "admin" || value.role === "operator" || value.role === "user");
}

function enterprise(value: unknown): value is EnterpriseFact {
  return effectiveFact(value) && id(value.projectId) && id(value.enterpriseId);
}

function membership(value: unknown): value is EnterpriseMembership {
  return enterprise(value) && "subjectId" in value && id(value.subjectId);
}

function list<T>(value: unknown, valid: (item: unknown) => item is T): value is T[] {
  // Array.from also visits holes: a sparse adapter result must not skip validation.
  return Array.isArray(value) && Array.from(value).every(valid);
}

function uniqueList<T>(value: unknown, valid: (item: unknown) => item is T): value is readonly T[] {
  return list(value, valid) && new Set(value).size === value.length;
}

function grant(value: unknown): value is EffectiveEnterpriseGrant {
  return membership(value) && "actions" in value && uniqueList(value.actions, action);
}

function record(value: unknown): value is EnterpriseRecordScope {
  return object(value) && id(value.recordId) && id(value.projectId) && id(value.enterpriseId)
    && (value.ownerSubjectId === undefined || id(value.ownerSubjectId))
    && (value.assigneeSubjectIds === undefined || uniqueList(value.assigneeSubjectIds, id));
}

function context(value: unknown): value is ServerVerifiedEnterpriseContext {
  return object(value) && id(value.projectId) && session(value.session) && membership(value.membership)
    && list(value.enterprises, enterprise)
    && list(value.grants, grant)
    && (value.record === undefined || record(value.record))
    && new Set(value.enterprises.map(item => item.enterpriseId)).size === value.enterprises.length
    && new Set(value.grants.map(item => item.enterpriseId)).size === value.grants.length;
}

function request(value: unknown): value is EnterpriseScopeRequest {
  return object(value) && id(value.projectId) && id(value.enterpriseId) && action(value.action)
    && (value.recordId === undefined || id(value.recordId));
}

function current(fact: EffectiveFact, now: number): boolean {
  return fact.active && fact.validFrom <= now && now < fact.expiresAt;
}

function deny(reason: EnterpriseScopeDenial): EnterpriseScopeDecision {
  // Never return input, other enterprise IDs, records, memberships or grant contents.
  return { allowed: false, reason };
}

/** Pure, fail-closed policy over server-verified facts; this is not an authentication guard. */
export function evaluateEnterpriseScope(
  facts: ServerVerifiedEnterpriseContext,
  selection: EnterpriseScopeRequest,
  now: number,
): EnterpriseScopeDecision {
  // Validate at runtime too: TypeScript types do not validate JSON or adapter output.
  if (!timestamp(now) || !context(facts)) return deny("INVALID_INPUT");
  if (object(selection) && id(selection.projectId) && action(selection.action)
    && (selection.enterpriseId === undefined || selection.enterpriseId === "")) {
    return deny("SCOPE_REQUIRED");
  }
  if (!request(selection)) return deny("INVALID_INPUT");

  const { projectId, session: identity, membership: member, enterprises, grants } = facts;
  if (selection.projectId !== projectId || identity.projectId !== projectId || member.projectId !== projectId
    || enterprises.some(item => item.projectId !== projectId) || grants.some(item => item.projectId !== projectId)
    || (facts.record !== undefined && facts.record.projectId !== projectId)) return deny("PROJECT_MISMATCH");
  if (member.subjectId !== identity.subjectId || grants.some(item => item.subjectId !== identity.subjectId)) {
    return deny("IDENTITY_MISMATCH");
  }
  if (!current(identity, now)) return deny("SESSION_INACTIVE");
  if (!current(member, now)) return deny("MEMBERSHIP_INACTIVE");

  const home = enterprises.find(item => item.enterpriseId === member.enterpriseId);
  const target = enterprises.find(item => item.enterpriseId === selection.enterpriseId);
  if (!home || !current(home, now) || !target || !current(target, now)) return deny("ENTERPRISE_UNAVAILABLE");
  // Unknown enterprise references indicate an inconsistent server snapshot; never repair or infer them.
  if (grants.some(item => !enterprises.some(company => company.enterpriseId === item.enterpriseId))) {
    return deny("INVALID_INPUT");
  }
  const permission = grants.find(item => item.enterpriseId === selection.enterpriseId);
  if (!permission) return deny("ENTERPRISE_NOT_GRANTED");
  if (!current(permission, now)) return deny("GRANT_INACTIVE");
  if (identity.role !== "admin" && member.enterpriseId !== target.enterpriseId) {
    return deny("MEMBERSHIP_SCOPE_MISMATCH");
  }
  if (!permission.actions.includes(selection.action)) return deny("ACTION_NOT_GRANTED");

  const item = facts.record;
  if (selection.recordId !== undefined || item !== undefined) {
    if (!item || !selection.recordId) return deny("RECORD_SCOPE_REQUIRED");
    if (item.recordId !== selection.recordId || item.enterpriseId !== target.enterpriseId) {
      return deny("RECORD_SCOPE_MISMATCH");
    }
  }
  if (identity.role === "user") {
    if (!item || (!item.ownerSubjectId && !item.assigneeSubjectIds?.length)) return deny("RECORD_SCOPE_REQUIRED");
    if (item.ownerSubjectId !== identity.subjectId && !item.assigneeSubjectIds?.includes(identity.subjectId)) {
      return deny("RECORD_NOT_ASSIGNED");
    }
  }

  return {
    allowed: true,
    scope: {
      projectId, enterpriseId: target.enterpriseId, action: selection.action,
      ...(selection.recordId === undefined ? {} : { recordId: selection.recordId }),
    },
  };
}
