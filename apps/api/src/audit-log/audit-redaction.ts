// F00 M03/M06: source redactText patterns, plus fail-closed read projection for historical rows.
import type { AuditLog, Prisma } from "@prisma/client";
export const REDACTED = "[REDACTED]";
export function redactText(input: string): string {
  return input.replace(/-----BEGIN [A-Z ]*(?:PRIVATE KEY|CERTIFICATE)-----[\s\S]*?-----END [A-Z ]*(?:PRIVATE KEY|CERTIFICATE)-----/gi, REDACTED)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, `Bearer ${REDACTED}`)
    .replace(/\bsk-[A-Za-z0-9._-]{8,}/gi, REDACTED)
    .replace(/((?:api[_-]?key|token|secret|password|passwd|authorization|cookie)\s*[:=]\s*)[^\s,;]+/gi, `$1${REDACTED}`);
}
const accountStatusActions = ["admin_account_disabled", "admin_account_enabled", "admin_account_status_denied"];
const accountReauthenticationActions = ["admin_client_account_reauthenticated", "admin_client_account_reauthentication_failed"];
const actions: Readonly<Record<string, readonly string[]>> = {
  files: ["upload", "list", "download"],
  auth: ["login", "login_failed", "logout", "password_changed", "password_change_failed", "admin_client_session_reauthenticated", "admin_client_session_reauthentication_failed", ...accountReauthenticationActions], rbac: ["permission_denied"],
  "client-auth": ["login", "login_failed", "login_rate_limited", "logout", "sessions_revoked", "admin_session_revoked", "password_reset_requested", "password_reset_rate_limited", "password_reset_failed", "password_reset_completed", "registration_requested", "registration_rate_limited", "verification_requested", "verification_rate_limited", "verification_failed", "email_verified", "password_changed", "password_change_failed", "password_change_rate_limited", "consent_changed", "consent_withdrawn", ...accountStatusActions],
  "ai-itrade-enterprise": ["directory.read", "context.read"],
  "admin-users": ["created", "updated", "enabled", "disabled", "deleted", "password_reset"],
  "rbac-management": ["role_created", "role_updated", "role_enabled", "role_disabled", "role_deleted", "role_permissions_assigned", "permission_created", "permission_updated", "permission_enabled", "permission_disabled", "permission_deleted"],
  menus: ["menu_created", "menu_updated", "menu_deleted"],
  dictionaries: ["dict_created", "dict_updated", "dict_deleted", "dict_item_created", "dict_item_updated", "dict_item_deleted"],
  configuration: ["scoped_config_updated", "project_status_updated"],
  "secret-center": ["secret_reference_created", "secret_reference_checked", "secret_reference_rotated", "secret_reference_cleared", "secret_reference_rebound"],
  runtime: ["job_retried", "job_cancelled", "outbox_retried"],
  "aij-ai": ["trace_listed"]
};
const resourceTypes = new Set(["admin-auth", "member_auth", "client_auth_session", "permission", "administrator", "role", "menu", "system_dict", "system_dict_item", "scoped_config", "project_profile", "secret_reference", "runtime_job", "runtime_outbox", "ai_execution_trace"]);
const fieldNames = new Set(["identity", "roles", "realName", "email", "phone", "roleIds", "roleCode", "roleName", "remark", "permissionIds", "permissionCode", "permissionName", "resourceType", "action", "apiPath", "name", "title", "parentId", "path", "icon", "sortOrder", "visible", "permissionCode", "status", "code", "description", "isPublic", "label", "value", "dictId", "configValue", "version", "reference", "sessionId", "page", "pageSize", "providerCode", "modelCode", "correlationId", "costSource", "startAt", "endAt"]);
const permissions = new Set(["aij.bootstrap.admin", "admin.user.manage", "admin.role.manage", "admin.permission.manage", "admin.menu.manage", "admin.dict.manage", "admin.config.manage", "admin.secret.manage", "admin.log.read", "admin.runtime.read", "admin.runtime.manage", "admin.client.read", "admin.client.sessions.revoke"]);
// Exact writer actions and controller paths only; these additions do not open other owners or URL prefixes.
const clientAuthRoutes: Readonly<Record<string, readonly string[]>> = {
  admin_account_disabled: ["/api/admin/clients/status"], admin_account_enabled: ["/api/admin/clients/status"], admin_account_status_denied: ["/api/admin/clients/status"],
  registration_requested: ["/api/client/auth/register"], registration_rate_limited: ["/api/client/auth/register"],
  verification_requested: ["/api/client/auth/email/verification/request"],
  verification_rate_limited: ["/api/client/auth/email/verification/request", "/api/client/auth/email/verification/confirm"],
  verification_failed: ["/api/client/auth/email/verification/confirm"], email_verified: ["/api/client/auth/email/verification/confirm"],
  password_changed: ["/api/client/auth/password"], password_change_failed: ["/api/client/auth/password"], password_change_rate_limited: ["/api/client/auth/password"],
  consent_changed: ["/api/client/auth/consents"], consent_withdrawn: ["/api/client/auth/consents"]
};
const enterpriseRoutes: Readonly<Record<string, string>> = {
  "directory.read": "/api/client/plugins/ai-itrade/enterprises", "context.read": "/api/client/plugins/ai-itrade/enterprise-context"
};
permissions.add("admin.client.manage");
function identifier(value: string | null) { return value === null ? null : /^(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|c[a-z0-9]{24})$/.test(value) && redactText(value) === value ? value : REDACTED; }
function summary(value: Prisma.JsonValue, allowIdentifiers = true) {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return REDACTED;
  const result: Record<string, unknown> = { redacted: true };
  // Keys and values are both allowlisted. Unknown nested data and even unlabelled strings are never echoed.
  for (const [key, allowed] of [["fields", fieldNames], ["requiredPermissions", permissions]] as const) {
    if (Array.isArray(value[key])) result[key] = (value[key] as Prisma.JsonArray).slice(0, 100).filter((v): v is string => typeof v === "string" && allowed.has(v));
  }
  for (const key of ["permissionIdsBefore", "permissionIdsAfter"] as const) if (Array.isArray(value[key])) result[key] = (value[key] as Prisma.JsonArray).slice(0, 100).map(v => allowIdentifiers && typeof v === "string" ? identifier(v) : REDACTED);
  // Stored correlation IDs are client-controlled; exact filtering is supported, raw values are hidden.
  if (Object.hasOwn(value, "correlationId")) result.correlationId = REDACTED;
  return result;
}
export function projectAudit(row: AuditLog) {
  const module = Object.hasOwn(actions, row.module) ? row.module : REDACTED;
  const path = row.path?.split(/[?#]/, 1)[0];
  const enterprise = module === "ai-itrade-enterprise";
  const fileAccess = module === "files";
  const fileRoute = fileAccess && ((row.action === "upload" && row.method === "POST" && path === "/api/client/files")
    || (row.action === "list" && row.method === "GET" && ["/api/client/files", "/api/admin/files"].includes(path ?? ""))
    || (row.action === "download" && row.method === "GET" && ["/api/client/files/:id", "/api/admin/files/:id"].includes(path ?? "")));
  const clientAuthRoute = module === "client-auth" && Object.hasOwn(clientAuthRoutes, row.action) && !!path && clientAuthRoutes[row.action].includes(path);
  const enterpriseRoute = enterprise && row.method === "GET" && Object.hasOwn(enterpriseRoutes, row.action) && enterpriseRoutes[row.action] === path;
  const accountReauthenticationRoute = module === "auth" && accountReauthenticationActions.includes(row.action) && row.method === "PATCH" && path === "/api/admin/clients/status";
  const consentResource = module === "client-auth" && ["consent_changed", "consent_withdrawn"].includes(row.action) && row.resourceType === "client_consent";
  const enterpriseResource = enterpriseRoute && row.resourceType === "plugin-enterprise";
  const routes = new Set(["/api/auth/login", "/api/auth/me", "/api/auth/logout", "/api/auth/password", "/api/client/auth/login", "/api/client/auth/logout", "/api/client/auth/sessions/revoke-all", "/api/client/auth/password/reset/request", "/api/client/auth/password/reset/confirm", "/api/admin/users", "/api/admin/clients", "/api/admin/clients/sessions/revoke", "/api/admin/roles", "/api/admin/menus", "/api/admin/logs", "/api/admin/scoped-configs", "/api/admin/secret-references", "/api/admin/runtime", "/api/admin/ai/traces"]);
  return { id: identifier(row.id), module, action: module !== REDACTED && actions[module].includes(row.action) ? row.action : REDACTED,
    userId: identifier(row.userId), userName: row.userName === null ? null : REDACTED,
    status: ["success", "failed", "error"].includes(row.status) ? row.status : REDACTED,
    resourceType: resourceTypes.has(row.resourceType) || consentResource || enterpriseResource || (fileRoute && row.resourceType === "client_file") ? row.resourceType : REDACTED,
    // The enterprise writer's resourceId is a request query value, even when shaped like a UUID/CUID.
    resourceId: (enterprise || fileAccess) && row.resourceId !== null ? REDACTED : identifier(row.resourceId),
    method: row.method && ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(row.method) ? row.method : null,
    path: path && (routes.has(path) || clientAuthRoute || enterpriseRoute || accountReauthenticationRoute || fileRoute) ? path : row.path === null ? null : REDACTED,
    requestSummary: summary(row.requestSummary, !enterprise && !fileAccess), beforeData: row.beforeData === null ? null : REDACTED, afterData: row.afterData === null ? null : REDACTED,
    errorMessage: row.errorMessage === null ? null : ["invalid_credentials", "permission_denied"].includes(row.errorMessage) ? row.errorMessage : REDACTED,
    ip: row.ip === null ? null : REDACTED, userAgent: row.userAgent === null ? null : REDACTED, createdAt: row.createdAt, redacted: true };
}
