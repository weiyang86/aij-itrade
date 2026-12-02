// Targeted display projection of the original audit API. No snapshots or free text.
type AuditRecord = { id: string; module: string; action: string; status: string; userId: string | null;
  resourceId: string | null; createdAt: string; projectId?: string | null; projectAttribution?: string };
const safeId = (value: unknown) => typeof value === "string" && /^(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|c[a-z0-9]{24})$/.test(value) ? value : "[REDACTED]";
function auditDisplay(row: AuditRecord) {
  const createdAt = typeof row.createdAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(row.createdAt) && Number.isFinite(Date.parse(row.createdAt)) ? new Date(row.createdAt).toISOString() : "[REDACTED]";
  return { id: safeId(row.id), action: row.action, status: row.status, createdAt, userId: safeId(row.userId), resourceId: safeId(row.resourceId),
    attribution: row.projectAttribution === "project" && safeId(row.projectId) === row.projectId ? "项目已归属" : row.projectAttribution === "legacy_global" && row.projectId === null ? "全局·归属未确认" : "归属信息不可用" };
}

export type AuthorizationAccount = {
  id: string; username: string; realName: string; status: string; isSuperAdmin: boolean;
  assignedRoles: { id: string; roleCode: string; roleName: string; status: string }[];
  effectiveRoleCodes: string[]; effectivePermissions: string[];
  authorizationState: "disabled" | "super_admin" | "role_assigned" | "unassigned";
};
export type AuthorizationOverview = {
  items: AuthorizationAccount[]; total: number; page: number; pageSize: number; generatedAt: string;
  summary: { scope: "all_non_deleted_administrators"; totalAccounts: number; activeAccounts: number; disabledAccounts: number;
    accountsWithActiveRoles: number; unassignedActiveAccounts: number; activeSuperAdministrators: number; activeRoles: number;
    registeredAuthorizationPages: { status: "not_delivered"; reason: string };
    enabledDataScopePolicies: { status: "not_delivered"; reason: string } };
};
type Request = <T>(path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<T>;
const changeModules = ["admin-users", "rbac-management", "menus"] as const;
const actionLabels: Readonly<Record<string, string>> = {
  created: "创建账号", updated: "更新账号或角色分配", enabled: "启用账号", disabled: "停用账号", deleted: "删除账号", password_reset: "重置账号凭据",
  role_created: "创建角色", role_updated: "更新角色", role_enabled: "启用角色", role_disabled: "停用角色", role_deleted: "删除角色", role_permissions_assigned: "调整角色权限",
  permission_created: "创建权限", permission_updated: "更新权限", permission_enabled: "启用权限", permission_disabled: "停用权限", permission_deleted: "删除权限",
  menu_created: "创建菜单", menu_updated: "更新菜单", menu_deleted: "删除菜单"
};

export function authorizationQuery(page: number, pageSize: number, q: string, status?: string) {
  return "/admin/authorization/overview?" + new URLSearchParams({ page: String(page), pageSize: String(pageSize),
    ...(q.trim() ? { q: q.trim() } : {}), ...(status ? { status } : {}) });
}

export async function recentAuthorizationChanges(request: Request, canReadAudit: boolean, signal: AbortSignal) {
  if (!canReadAudit) return [];
  // Each module's four latest rows suffice to find the latest four across these modules.
  // The existing audit endpoint remains responsible for scope and safe projection.
  const pages = await Promise.all(changeModules.map(module => request<{ items: AuditRecord[] }>("/admin/logs?" +
    new URLSearchParams({ module, status: "success", page: "1", pageSize: "4" }), "GET", undefined, signal)));
  return pages.flatMap(page => page.items).filter(row => changeModules.includes(row.module as typeof changeModules[number]))
    .map(auditDisplay).filter(row => Object.hasOwn(actionLabels, row.action) && row.status === "success")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).slice(0, 4)
    .map(row => ({ id: row.id, action: actionLabels[row.action], createdAt: row.createdAt, userId: row.userId,
      resourceId: row.resourceId, attribution: row.attribution }));
}
