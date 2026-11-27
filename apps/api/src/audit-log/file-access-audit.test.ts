import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { AuditLog, Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import type { ManagementAccessService } from "../rbac/management-access.service";
import type { PermissionsService } from "../rbac/permissions.service";
import { AuditQueryService } from "./audit-query.service";
import { AuditQueryDto } from "./dto";
import { projectAudit, REDACTED } from "./audit-redaction";

const id = "33333333-3333-4333-8333-333333333333", secret = "FILE_PRIVATE_CANARY";
function row(overrides: Partial<AuditLog>): AuditLog {
  return { id, workspaceId: null, module: "files", action: "download", status: "success", userId: id, userName: null,
    resourceType: "client_file", resourceId: id, method: "GET", path: "/api/client/files/:id",
    requestSummary: { correlationId: secret, actorId: secret, filename: secret, objectKey: secret },
    beforeData: null, afterData: null, errorMessage: null, ip: null, userAgent: null, createdAt: new Date(), ...overrides };
}
for (const [action, method, path] of [
  ["upload", "POST", "/api/client/files"], ["list", "GET", "/api/client/files"], ["list", "GET", "/api/admin/files"],
  ["download", "GET", "/api/client/files/:id"], ["download", "GET", "/api/admin/files/:id"],
]) for (const status of ["success", "failed"]) {
  test(`file projection permits fixed ${action}/${status} metadata at ${path}`, () => {
    const p = projectAudit(row({ action, method, path, status }));
    assert.equal(p.module, "files"); assert.equal(p.action, action); assert.equal(p.path, path);
    assert.equal(p.status, status); assert.equal(p.resourceType, "client_file");
    assert.equal(p.resourceId, REDACTED); assert.ok(!JSON.stringify(p).includes(secret));
  });
}
test("unknown file routes and nonexistent Admin upload do not gain safe route/resource projection", () => {
  for (const input of [row({ path: "/api/client/files/secret-object" }), row({ action: "upload", method: "POST", path: "/api/admin/files" })]) {
    const p = projectAudit(input); assert.equal(p.path, REDACTED); assert.equal(p.resourceType, REDACTED);
  }
});
test("file audit query matches opaque digest only for files and keeps workspace/filter constraints", async () => {
  const correlationId = "b4-file-request-cc123456-1234-4123-8123-123456789012";
  let where: Prisma.AuditLogWhereInput | undefined, authorizations = 0;
  const tx = { auditLog: {
    count: async (args: { where: Prisma.AuditLogWhereInput }) => { where = args.where; return 0; },
    findMany: async () => []
  } };
  const prisma = { $transaction: async (operation: (value: typeof tx) => unknown) => operation(tx) };
  const access = { database: async (operation: () => unknown) => operation() };
  const permissions = { authorizeInTransaction: async () => { authorizations++; } };
  const service = new AuditQueryService(prisma as unknown as PrismaService, access as unknown as ManagementAccessService, permissions as unknown as PermissionsService);
  await service.list(Object.assign(new AuditQueryDto(), { correlationId, status: "failed" as const }), id);
  assert.equal(authorizations, 1); assert.equal(where?.workspaceId, null); assert.equal(where?.status, "failed");
  assert.deepEqual(where?.OR, [
    { requestSummary: { path: ["correlationId"], equals: correlationId } },
    { module: "files", requestSummary: { path: ["correlationIdHash"], equals: createHash("sha256").update(correlationId).digest("hex") } }
  ]);
});
