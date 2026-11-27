import assert from "node:assert/strict";
import test from "node:test";
import type { AuditLog } from "@prisma/client";
import { projectAudit, REDACTED, redactText } from "./audit-redaction";

const memberId = "11111111-1111-4111-8111-111111111111";
const enterpriseId = "22222222-2222-4222-8222-222222222222";
const cuid = "c123456789012345678901234";
const canary = "ITRADE_PRIVATE_CANARY_8f48b367";
const email = "audit-private@example.invalid";
function row(overrides: Partial<AuditLog> = {}): AuditLog {
  return {
    id: "33333333-3333-4333-8333-333333333333", workspaceId: null,
    module: "client-auth", action: "login", status: "success", userId: memberId, userName: null,
    resourceType: "member_auth", resourceId: memberId, method: "POST", path: "/api/client/auth/login",
    requestSummary: { correlationId: canary }, beforeData: null, afterData: null, errorMessage: null,
    ip: null, userAgent: null, createdAt: new Date("2026-11-27T12:00:00.000Z"), ...overrides
  };
}

// Taken from ClientAuthService.audit/call sites and ClientAuthController, including both rate-limit paths.
const clientEvents = [
  ["registration_requested", "success", "POST", "register"],
  ["registration_rate_limited", "failed", "POST", "register"],
  ["verification_requested", "success", "POST", "email/verification/request"],
  ["verification_rate_limited", "failed", "POST", "email/verification/request"],
  ["verification_rate_limited", "failed", "POST", "email/verification/confirm"],
  ["verification_failed", "failed", "POST", "email/verification/confirm"],
  ["email_verified", "success", "POST", "email/verification/confirm"],
  ["password_changed", "success", "PATCH", "password"],
  ["password_change_failed", "failed", "PATCH", "password"],
  ["password_change_rate_limited", "failed", "PATCH", "password"],
  ["consent_changed", "success", "PATCH", "consents"],
  ["consent_withdrawn", "success", "PATCH", "consents"],
  ["login", "success", "POST", "login"],
  ["login_failed", "failed", "POST", "login"],
  ["login_rate_limited", "failed", "POST", "login"],
  ["logout", "success", "POST", "logout"],
  ["sessions_revoked", "success", "POST", "sessions/revoke-all"],
  ["password_reset_requested", "success", "POST", "password/reset/request"],
  ["password_reset_rate_limited", "failed", "POST", "password/reset/request"],
  ["password_reset_rate_limited", "failed", "POST", "password/reset/confirm"],
  ["password_reset_failed", "failed", "POST", "password/reset/confirm"],
  ["password_reset_completed", "success", "POST", "password/reset/confirm"]
] as const;

for (const [action, status, method, suffix] of clientEvents) {
  test(`client-auth ${action} projects ${method} ${suffix} and strips query/fragment`, () => {
    const path = `/api/client/auth/${suffix}`;
    const resourceType = action.startsWith("consent_") ? "client_consent" : "member_auth";
    const input = row({ action, status, method, resourceType, path: `${path}?email=${email}&token=${canary}#${canary}` });
    const original = structuredClone(input);
    const projected = projectAudit(input);
    assert.equal(projected.module, "client-auth");
    assert.equal(projected.action, action);
    assert.equal(projected.status, status);
    assert.equal(projected.method, method);
    assert.equal(projected.resourceType, resourceType);
    assert.equal(projected.resourceId, memberId);
    assert.equal(projected.path, path);
    assert.deepEqual(projected.requestSummary, { redacted: true, correlationId: REDACTED });
    assert.equal(projected.redacted, true);
    assert.ok(!JSON.stringify(projected).includes(canary));
    assert.ok(!JSON.stringify(projected).includes(email));
    assert.deepEqual(input, original, "projection never rewrites the persisted row");
  });
}

test("existing administrator session revoke projection remains available", () => {
  const projected = projectAudit(row({ action: "admin_session_revoked", resourceType: "client_auth_session", resourceId: cuid,
    path: "/api/admin/clients/sessions/revoke", requestSummary: { fields: ["sessionId"], correlationId: canary } }));
  assert.equal(projected.action, "admin_session_revoked");
  assert.equal(projected.resourceType, "client_auth_session");
  assert.equal(projected.resourceId, cuid);
  assert.deepEqual(projected.requestSummary, { redacted: true, fields: ["sessionId"], correlationId: REDACTED });
});

test("all current client actions hide hostile consent, owner, nested PII and credentials without inventing an identity", () => {
  for (const [action, status, method, suffix] of clientEvents) {
    const projected = projectAudit(row({ action, status, method, path: `/api/client/auth/${suffix}`, userId: null, resourceId: null,
      requestSummary: { redacted: false, correlationId: canary, email, phone: canary, token: canary, password: canary,
        enterpriseId, ownerMemberId: enterpriseId, consent: { granted: true, textVersion: canary, textDigest: canary },
        nested: [{ contact: email, credentials: { authorization: `Bearer ${canary}` } }] },
      beforeData: { email, passwordHash: canary }, afterData: [{ token: canary }], errorMessage: canary, userName: email, ip: canary, userAgent: canary }));
    assert.equal(projected.resourceId, null);
    assert.equal(projected.userId, null);
    assert.deepEqual(projected.requestSummary, { redacted: true, correlationId: REDACTED });
    for (const key of ["beforeData", "afterData", "errorMessage", "userName", "ip", "userAgent"] as const) assert.equal(projected[key], REDACTED);
    for (const secret of [canary, email, enterpriseId, "passwordHash", "nested", "textDigest"]) assert.ok(!JSON.stringify(projected).includes(secret));
  }
});

const enterpriseEvents = [
  ["directory.read", "/api/client/plugins/ai-itrade/enterprises"],
  ["context.read", "/api/client/plugins/ai-itrade/enterprise-context"]
] as const;
for (const [action, path] of enterpriseEvents) {
  for (const status of ["success", "failed"] as const) {
    test(`enterprise ${action} ${status} preserves fixed GET metadata and hides client target/owner data`, () => {
      const projected = projectAudit(row({ module: "ai-itrade-enterprise", action, status, method: "GET", resourceType: "plugin-enterprise",
        resourceId: enterpriseId, userName: email, path: `${path}?enterpriseId=${enterpriseId}&token=${canary}#${canary}`,
        requestSummary: { enterpriseId, projectId: cuid, workspaceId: cuid, ownerMemberId: memberId, correlationId: canary,
          permissionIdsBefore: [enterpriseId], permissionIdsAfter: [cuid], nested: { email, token: canary } } }));
      assert.equal(projected.module, "ai-itrade-enterprise");
      assert.equal(projected.action, action);
      assert.equal(projected.status, status);
      assert.equal(projected.method, "GET");
      assert.equal(projected.path, path);
      assert.equal(projected.resourceType, "plugin-enterprise");
      assert.equal(projected.userId, memberId, "verified session actor retains the existing identifier policy");
      assert.equal(projected.userName, REDACTED);
      assert.equal(projected.resourceId, REDACTED);
      assert.deepEqual(projected.requestSummary, { redacted: true, correlationId: REDACTED,
        permissionIdsBefore: [REDACTED], permissionIdsAfter: [REDACTED] });
      for (const secret of [enterpriseId, cuid, email, canary]) assert.ok(!JSON.stringify(projected).includes(secret));
    });
  }
  test(`enterprise ${action} hides current writer denied status without relabelling it`, () => {
    const projected = projectAudit(row({ module: "ai-itrade-enterprise", action, status: "denied", method: "GET", path, resourceType: "plugin-enterprise" }));
    assert.equal(projected.action, action);
    assert.equal(projected.path, path);
    assert.equal(projected.status, REDACTED, "writer must normalize denied to the already allowed failed status");
  });
  for (const resourceId of [enterpriseId, cuid, "client-owned-enterprise", email, null]) {
    test(`enterprise ${action} does not echo request resourceId ${resourceId === null ? "null" : resourceId === enterpriseId ? "UUID" : resourceId === cuid ? "CUID" : resourceId === email ? "PII" : "opaque"}`, () => {
      const projected = projectAudit(row({ module: "ai-itrade-enterprise", action, method: "GET", path, resourceType: "plugin-enterprise", resourceId }));
      assert.equal(projected.resourceId, resourceId === null ? null : REDACTED);
    });
  }
}

for (const module of ["unknown-owner", "ai-itrade", "ai-itrade-enterprise-extra", "client-auth-extra", "__proto__", "constructor"]) {
  test(`unknown/unrelated owner ${module} cannot inherit added actions, paths or resource types`, () => {
    for (const [action, path, resourceType] of [
      ["consent_changed", "/api/client/auth/consents", "client_consent"],
      ["directory.read", enterpriseEvents[0][1], "plugin-enterprise"]
    ]) {
      const projected = projectAudit(row({ module, action, method: "GET", path, resourceType }));
      assert.equal(projected.module, REDACTED);
      assert.equal(projected.action, REDACTED);
      assert.equal(projected.path, REDACTED);
      assert.equal(projected.resourceType, REDACTED);
    }
  });
}

for (const [module, action, path, resourceType] of [
  ["auth", "consent_changed", "/api/client/auth/consents", "client_consent"],
  ["client-auth", "directory.read", enterpriseEvents[0][1], "plugin-enterprise"],
  ["ai-itrade-enterprise", "consent_changed", "/api/client/auth/consents", "client_consent"],
  ["client-auth", "registration_requested_extra", "/api/client/auth/register", "client_consent"],
  ["client-auth", "constructor", "/api/client/auth/consents", "client_consent"],
  ["ai-itrade-enterprise", "context.read.extra", enterpriseEvents[1][1], "plugin-enterprise"],
  ["ai-itrade-enterprise", "__proto__", enterpriseEvents[0][1], "plugin-enterprise"]
]) {
  test(`${module}/${action} cannot expose an unregistered action or its new route/type`, () => {
    const projected = projectAudit(row({ module, action, path, method: "GET", resourceType }));
    assert.equal(projected.module, module);
    assert.equal(projected.action, REDACTED);
    assert.equal(projected.path, REDACTED);
    assert.equal(projected.resourceType, REDACTED);
  });
}

for (const [action, path] of [...clientEvents.map(([action, , , suffix]) => [action, `/api/client/auth/${suffix}`] as const), ...enterpriseEvents]) {
  test(`${action} exact path ${path} rejects prefix, suffix, encoded and absolute variants`, () => {
    const module = action.includes(".read") ? "ai-itrade-enterprise" : "client-auth";
    for (const variant of [`${path}/`, `${path}/${canary}`, `${path}-extra`, `${path}%3Ftoken=${canary}`, `/other${path}`, `https://example.invalid${path}`]) {
      const projected = projectAudit(row({ module, action, path: variant, method: "GET" }));
      assert.equal(projected.path, REDACTED);
      assert.ok(!JSON.stringify(projected).includes(canary));
    }
    assert.equal(projectAudit(row({ module, action, method: "GET", path: `${path}#${canary}` })).path, path);
  });
}

test("enterprise actions cannot swap their fixed routes or use a write method", () => {
  for (const [index, [action, path]] of enterpriseEvents.entries()) {
    const base = row({ module: "ai-itrade-enterprise", action, path, method: "GET", resourceType: "plugin-enterprise" });
    for (const overrides of [{ path: enterpriseEvents[1 - index][1] }, { method: "POST" }, { method: "PATCH" }, { method: null }]) {
      const projected = projectAudit({ ...base, ...overrides });
      assert.equal(projected.path, REDACTED);
      assert.equal(projected.resourceType, REDACTED);
    }
  }
});

test("new client actions do not reveal a different new action's path or an unknown type", () => {
  assert.equal(projectAudit(row({ action: "email_verified", path: "/api/client/auth/register" })).path, REDACTED);
  assert.equal(projectAudit(row({ action: "consent_changed", resourceType: "client_consent_extra", path: "/api/client/auth/consents" })).resourceType, REDACTED);
});

test("current password writer POST is shown as stored until coordinator fixes it to PATCH", () => {
  const projected = projectAudit(row({ action: "password_changed", path: "/api/client/auth/password", method: "POST" }));
  assert.equal(projected.method, "POST", "read projection must not fabricate a controller method");
  assert.equal(projected.action, "password_changed");
  assert.equal(projected.path, "/api/client/auth/password");
});

test("existing status whitelist stays success/failed/error for both added owners", () => {
  for (const module of ["client-auth", "ai-itrade-enterprise"]) {
    for (const status of ["success", "failed", "error", "denied", "pending", canary]) {
      assert.equal(projectAudit(row({ module, status })).status, ["success", "failed", "error"].includes(status) ? status : REDACTED);
    }
  }
});

test("legacy redaction preserves safe metadata while hiding nested, array and unlabelled PII/credentials", () => {
  const input = row({ module: "auth", action: "login_failed", status: "failed", resourceType: "admin-auth",
    userName: email, ip: canary, userAgent: `Bearer ${canary}`, path: `/api/auth/login?password=${canary}#${email}`,
    errorMessage: `password=${canary}`,
    requestSummary: { redacted: false, fields: ["status", canary, { email }], requiredPermissions: ["admin.log.read", canary],
      permissionIdsBefore: [memberId, canary, 123], permissionIdsAfter: [cuid], correlationId: canary,
      authorization: `Bearer ${canary}`, [canary]: email, nested: { email, api_key: canary, cookie: [canary] } },
    beforeData: { status: "active", passwordHash: canary, nested: [{ otp: canary, email }] }, afterData: [email, { token: canary }] });
  const original = structuredClone(input), projected = projectAudit(input);
  assert.deepEqual(projected.requestSummary, { redacted: true, fields: ["status"], requiredPermissions: ["admin.log.read"],
    permissionIdsBefore: [memberId, REDACTED, REDACTED], permissionIdsAfter: [cuid], correlationId: REDACTED });
  for (const key of ["userName", "ip", "userAgent", "errorMessage", "beforeData", "afterData"] as const) assert.equal(projected[key], REDACTED);
  assert.equal(projected.module, "auth");
  assert.equal(projected.action, "login_failed");
  assert.equal(projected.path, "/api/auth/login");
  assert.equal(projected.resourceId, memberId);
  assert.equal(projected.id, input.id);
  assert.equal(projected.createdAt, input.createdAt);
  for (const secret of [canary, email, "passwordHash", "api_key", "nested"]) assert.ok(!JSON.stringify(projected).includes(secret));
  assert.deepEqual(input, original);
});

test("unknown historical metadata, methods and resource types remain fail closed", () => {
  const projected = projectAudit(row({ id: canary, module: canary, action: canary, status: canary, userId: canary, userName: canary,
    resourceType: canary, resourceId: canary, method: canary, path: `https://user:${canary}@example.invalid/${canary}`,
    requestSummary: canary, beforeData: { [canary]: canary }, afterData: [canary], errorMessage: canary, ip: canary, userAgent: canary }));
  for (const key of ["id", "module", "action", "status", "userId", "userName", "resourceType", "resourceId", "path", "requestSummary", "beforeData", "afterData", "errorMessage", "ip", "userAgent"] as const) assert.equal(projected[key], REDACTED);
  assert.equal(projected.method, null);
  assert.ok(!JSON.stringify(projected).includes(canary));
});

test("new owners also hide scalar/array summaries and preserve nulls", () => {
  for (const module of ["client-auth", "ai-itrade-enterprise"]) {
    for (const requestSummary of [canary, [email, { token: canary }], 42, true]) assert.equal(projectAudit(row({ module, requestSummary })).requestSummary, REDACTED);
    const projected = projectAudit(row({ module, userId: null, resourceId: null, path: null, method: null, requestSummary: null }));
    for (const key of ["userId", "resourceId", "path", "method", "requestSummary", "beforeData", "afterData", "errorMessage", "ip", "userAgent"] as const) assert.equal(projected[key], null);
  }
});

test("summary arrays keep existing bounds and exact field/permission allowlists", () => {
  const projected = projectAudit(row({ requestSummary: { fields: [...Array(100).fill("status"), "email"],
    requiredPermissions: ["admin.log.read", "admin.log.read.extra", "plugin.ai-itrade.project.view"], permissionIdsBefore: Array(101).fill(memberId) } }));
  assert.deepEqual(projected.requestSummary, { redacted: true, fields: Array(100).fill("status"), requiredPermissions: ["admin.log.read"], permissionIdsBefore: Array(100).fill(memberId) });
});

test("existing public error-code whitelist and unsafe identifier masking are retained", () => {
  for (const errorMessage of ["invalid_credentials", "permission_denied", canary]) assert.equal(projectAudit(row({ errorMessage })).errorMessage, errorMessage === canary ? REDACTED : errorMessage);
  for (const value of [email, `Bearer ${canary}`, "not-a-server-id"]) {
    const projected = projectAudit(row({ userId: value, resourceId: value }));
    assert.equal(projected.userId, REDACTED);
    assert.equal(projected.resourceId, REDACTED);
  }
});

test("existing text redaction covers bearer/key/credential assignments and multiline PEM", () => {
  for (const input of [`Bearer ${canary}`, `sk-${canary}`, ...["api_key", "token", "secret", "password", "passwd", "authorization", "cookie"].map(key => `${key}=${canary}`),
    `-----BEGIN PRIVATE KEY-----\n${canary}\n-----END PRIVATE KEY-----`, `-----BEGIN CERTIFICATE-----\n${canary}\n-----END CERTIFICATE-----`]) assert.ok(!redactText(input).includes(canary));
  assert.equal(redactText("login_failed"), "login_failed");
});
