import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { evaluateEnterpriseScope } from "../enterprise-scope/enterprise-scope";
import type { EnterpriseAction, EnterpriseRole, ServerVerifiedEnterpriseContext } from "../enterprise-scope/types";
import type {
  EnterpriseContext, EnterpriseDirectory, EnterpriseSnapshot, EnterpriseSummary,
  SnapshotEnterprise, SnapshotMembership, SnapshotRecord,
} from "./types";

const permissionCodes = {
  view: "workspace.context.read",
  operate: "plugin.ai-itrade.enterprise.operate",
  export: "plugin.ai-itrade.enterprise.export",
} as const;

function role(code: unknown): EnterpriseRole | null {
  if (code === "ai-itrade-admin") return "admin";
  if (code === "ai-itrade-operator") return "operator";
  if (code === "ai-itrade-user") return "user";
  return null;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}

function timestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function list<T>(value: unknown, valid: (item: unknown) => item is T): value is readonly T[] {
  return Array.isArray(value) && Array.from(value).every(valid);
}

function unique<T>(items: readonly T[], key: (item: T) => unknown): boolean {
  return new Set(items.map(key)).size === items.length;
}

function strings(value: unknown): value is readonly string[] {
  return list(value, text) && unique(value, item => item);
}

function enterprise(value: unknown): value is SnapshotEnterprise {
  return object(value) && text(value.id) && text(value.projectId) && text(value.workspaceId)
    && text(value.workspaceName) && text(value.code) && text(value.name)
    && typeof value.active === "boolean" && typeof value.synthetic === "boolean";
}

function membership(value: unknown): value is SnapshotMembership {
  return object(value) && text(value.enterpriseId) && text(value.workspaceId) && text(value.memberId)
    && role(value.roleCode) !== null && strings(value.permissions) && typeof value.active === "boolean";
}

function record(value: unknown): value is SnapshotRecord {
  return object(value) && text(value.id) && text(value.projectId) && text(value.enterpriseId)
    && text(value.kind) && text(value.title) && text(value.sourceRef) && text(value.ownerSubjectId)
    && strings(value.assigneeSubjectIds) && typeof value.synthetic === "boolean" && typeof value.active === "boolean";
}

function snapshotShape(value: unknown): value is EnterpriseSnapshot {
  return object(value) && object(value.project) && text(value.project.id) && text(value.project.name)
    && object(value.identity) && text(value.identity.id) && text(value.identity.displayName)
    && object(value.session) && typeof value.session.active === "boolean"
    && timestamp(value.session.validFrom) && timestamp(value.session.expiresAt)
    && value.session.validFrom < value.session.expiresAt
    && (value.homeEnterpriseId === null || text(value.homeEnterpriseId))
    && list(value.enterprises, enterprise) && list(value.memberships, membership) && list(value.records, record);
}

function forbidden(): never {
  // Keep malformed snapshots, revoked access and forged choices indistinguishable.
  throw new ForbiddenException("Enterprise access denied");
}

/** Validate the complete repository snapshot; never merge duplicates or choose a fallback home. */
function validate(snapshot: EnterpriseSnapshot, now: number, correlationId: string | null): void {
  if (!timestamp(now) || (correlationId !== null && !text(correlationId)) || !snapshotShape(snapshot)) forbidden();
  const { project, identity, session, enterprises, memberships, records } = snapshot;
  if (!session.active || now < session.validFrom || now >= session.expiresAt) forbidden();
  if (!unique(enterprises, item => item.id) || !unique(enterprises, item => item.workspaceId)
    || !unique(enterprises, item => item.code) || !unique(memberships, item => item.enterpriseId)
    || !unique(memberships, item => item.workspaceId) || !unique(records, item => item.id)) forbidden();
  if (enterprises.some(item => item.projectId !== project.id)) forbidden();
  const byId = new Map(enterprises.map(item => [item.id, item]));
  if (memberships.some(item => item.memberId !== identity.id
    || byId.get(item.enterpriseId)?.workspaceId !== item.workspaceId)) forbidden();
  if (records.some(item => item.projectId !== project.id || !byId.has(item.enterpriseId))) forbidden();
  if (snapshot.homeEnterpriseId !== null) {
    const home = byId.get(snapshot.homeEnterpriseId);
    const member = memberships.find(item => item.enterpriseId === snapshot.homeEnterpriseId);
    if (!home?.active || !member?.active) forbidden();
  }
}

function rights(member: SnapshotMembership): EnterpriseSummary["rights"] {
  return {
    view: member.permissions.includes(permissionCodes.view),
    operate: member.permissions.includes(permissionCodes.operate),
    export: member.permissions.includes(permissionCodes.export),
  };
}

function directory(snapshot: EnterpriseSnapshot, correlationId: string | null): EnterpriseDirectory {
  const homeMember = snapshot.memberships.find(item => item.enterpriseId === snapshot.homeEnterpriseId);
  const homeRole = homeMember ? role(homeMember.roleCode) : null;
  const enterprises: EnterpriseSummary[] = [];
  if (snapshot.homeEnterpriseId !== null && homeRole !== null) {
    for (const item of snapshot.enterprises) {
      const member = snapshot.memberships.find(candidate => candidate.enterpriseId === item.id);
      if (!item.active || !member?.active || (homeRole !== "admin" && item.id !== snapshot.homeEnterpriseId)) continue;
      const permissions = rights(member);
      if (!permissions.view) continue;
      // C1 permits user enterprise metadata; this is not enterprise-wide record authorization.
      enterprises.push({ id: item.id, code: item.code, name: item.name, workspaceId: item.workspaceId,
        role: homeRole, rights: permissions, synthetic: item.synthetic });
    }
  }
  return { project: { id: snapshot.project.id, name: snapshot.project.name },
    identity: { id: snapshot.identity.id, displayName: snapshot.identity.displayName },
    homeEnterpriseId: snapshot.homeEnterpriseId, enterprises, correlationId };
}

/** Pure C1.1 port. Only call with freshly server-resolved, guard-protected repository facts. */
export function resolveEnterpriseDirectory(
  snapshot: EnterpriseSnapshot, now: number, correlationId: string | null,
): EnterpriseDirectory {
  validate(snapshot, now, correlationId);
  return directory(snapshot, correlationId);
}

function scopeFacts(snapshot: EnterpriseSnapshot, homeRole: EnterpriseRole): ServerVerifiedEnterpriseContext {
  const { active, validFrom, expiresAt } = snapshot.session;
  return {
    projectId: snapshot.project.id,
    session: { subjectId: snapshot.identity.id, projectId: snapshot.project.id, role: homeRole, active, validFrom, expiresAt },
    // validate() already requires the unique, active, real home membership.
    membership: { subjectId: snapshot.identity.id, projectId: snapshot.project.id,
      enterpriseId: snapshot.homeEnterpriseId!, active: true, validFrom, expiresAt },
    enterprises: snapshot.enterprises.map(item => ({ enterpriseId: item.id, projectId: item.projectId,
      active: item.active, validFrom, expiresAt })),
    grants: snapshot.memberships.map(item => ({ subjectId: item.memberId, projectId: snapshot.project.id,
      enterpriseId: item.enterpriseId, active: item.active, validFrom, expiresAt,
      actions: (Object.keys(permissionCodes) as EnterpriseAction[]).filter(action => item.permissions.includes(permissionCodes[action])) })),
  };
}

/** A selection never supplies project, subject, role, workspace, owner or permissions. */
export function resolveEnterpriseContext(
  snapshot: EnterpriseSnapshot, enterpriseId: string, now: number, correlationId: string | null,
): EnterpriseContext {
  validate(snapshot, now, correlationId);
  if (!text(enterpriseId)) throw new BadRequestException("Enterprise selection required");
  const selected = directory(snapshot, correlationId).enterprises.find(item => item.id === enterpriseId);
  if (!selected) forbidden();
  const company = snapshot.enterprises.find(item => item.id === selected.id)!;
  const member = snapshot.memberships.find(item => item.enterpriseId === selected.id)!;
  const facts = scopeFacts(snapshot, selected.role);
  const records: EnterpriseContext["records"] = [];
  for (const item of snapshot.records) {
    if (!item.active || item.enterpriseId !== selected.id) continue;
    const decision = evaluateEnterpriseScope({ ...facts, record: { recordId: item.id, projectId: item.projectId,
      enterpriseId: item.enterpriseId, ownerSubjectId: item.ownerSubjectId, assigneeSubjectIds: item.assigneeSubjectIds } },
    { projectId: snapshot.project.id, enterpriseId: selected.id, action: "view", recordId: item.id }, now);
    if (!decision.allowed) continue;
    records.push({ id: item.id, enterpriseId: item.enterpriseId, kind: item.kind, title: item.title,
      sourceRef: item.sourceRef, synthetic: item.synthetic,
      access: item.ownerSubjectId === snapshot.identity.id ? "own"
        : item.assigneeSubjectIds.includes(snapshot.identity.id) ? "assigned" : "enterprise" });
  }
  return {
    host: {
      audience: "client", identity: { id: snapshot.identity.id, displayName: snapshot.identity.displayName },
      project: { id: snapshot.project.id, name: snapshot.project.name },
      currentScope: { kind: "workspace", id: company.workspaceId, name: company.workspaceName,
        role: member.roleCode, permissions: [...member.permissions] },
      permissions: [...member.permissions],
      navigationItems: [{ id: "overview", label: "工作区概览", href: "/ai-itrade", permission: permissionCodes.view }],
      // The protected host must establish configuration and enabled installation before calling this port.
      plugin: { code: "ai-itrade", configured: true, enabled: true, installation: "enabled" }, correlationId,
    },
    enterprise: selected, records, correlationId,
  };
}
