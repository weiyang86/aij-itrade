import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { SELF_DECLARED_DEPS_METADATA } from "@nestjs/common/constants";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { FileAccessAuditService, type FileAuditLogPort } from "./file-access-audit.service";
import type { FileAuditInput } from "./file-audit-input";
import { FILE_AUDIT_UNAVAILABLE, fileAuditContext, fileAuditFailure, fileAuditRecord, type FileAuditRecord } from "./file-audit-record";

const actorId = "c123456789012345678901234";
const resourceId = "aa123456-1234-4123-8123-123456789012";
const uploadedResourceId = "bb123456-1234-4123-8123-123456789012";
const correlationId = "cc123456-1234-4123-8123-123456789012";
const base: FileAuditInput = { action: "download", actorKind: "client", actorId, projectId: "aij-itrade", correlationId, resourceId };
const secret = "SYNTHETIC-CANARY password=secret token=token-value hash=abcdef SELECT * FROM private /private/upload.pdf https://private.invalid/object";

function fixture(write?: (data: FileAuditRecord) => Promise<unknown>) {
  const records: FileAuditRecord[] = [];
  const port: FileAuditLogPort = { auditLog: { create: async ({ data }) => {
    records.push(data);
    return write ? write(data) : { id: "ignored-audit-result" };
  } } };
  return { records, port, service: new FileAccessAuditService(port) };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}

async function rejected(promise: Promise<unknown>): Promise<unknown> {
  try { await promise; }
  catch (error) { return error; }
  assert.fail("Expected a rejection");
}

function assertUnavailable(error: unknown) {
  assert.ok(error instanceof ServiceUnavailableException);
  assert.equal(error.getStatus(), 503);
  assert.equal(error.message, FILE_AUDIT_UNAVAILABLE);
  assert.deepEqual(error.getResponse(), { message: FILE_AUDIT_UNAVAILABLE, error: "Service Unavailable", statusCode: 503 });
  assert.equal(error.cause, undefined);
  assert.ok(!JSON.stringify(error).includes(secret));
}

for (const actorKind of ["client", "admin"] as const) {
  for (const action of ["upload", "list", "download"] as const) {
    const path = `/api/${actorKind}/files${action === "download" ? "/:id" : ""}`;
    const method = action === "upload" ? "POST" : "GET";
    test(`execute ${actorKind} ${action} success preserves result and writes the exact safe record`, async () => {
      const f = fixture();
      const input = { ...base, actorKind, action };
      const result = { id: uploadedResourceId, originalName: secret, objectKey: secret, bytes: Buffer.from(secret), url: secret, checksum: secret };
      let calls = 0;
      assert.equal(await f.service.execute(input, async () => { calls++; return result; }), result);
      assert.equal(calls, 1);
      assert.deepEqual(f.records, [{
        module: "files", action, status: "success", resourceType: "client_file",
        resourceId: action === "upload" ? uploadedResourceId : action === "download" ? resourceId : null,
        userId: actorKind === "admin" ? actorId : null, workspaceId: null, method, path, errorMessage: null,
        requestSummary: { correlationId, projectId: "aij-itrade", actorKind, actorId, method, path },
      }]);
      assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
    });

    test(`execute ${actorKind} ${action} failure audits before rethrowing the same owner error`, async () => {
      const f = fixture();
      const error = new NotFoundException(secret);
      assert.equal(await rejected(f.service.execute({ ...base, actorKind, action }, async () => { throw error; })), error);
      assert.equal(f.records.length, 1);
      assert.equal(f.records[0].module, "files");
      assert.equal(f.records[0].action, action);
      assert.equal(f.records[0].status, "failed");
      assert.equal(f.records[0].errorMessage, "file_not_found");
      assert.equal(f.records[0].userId, actorKind === "admin" ? actorId : null);
      assert.equal(f.records[0].resourceId, action === "list" ? null : resourceId);
      assert.deepEqual(f.records[0].requestSummary, { correlationId, projectId: "aij-itrade", actorKind, actorId, method, path, httpStatus: 404 });
      assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
    });
  }
}

test("Nest injection selects the existing PrismaService and the production delegate fits the minimal port", () => {
  assert.deepEqual(Reflect.getMetadata(SELF_DECLARED_DEPS_METADATA, FileAccessAuditService), [{ index: 0, param: PrismaService }]);
  // Compiles against the real generated Prisma delegate without constructing or connecting it.
  const acceptProduction = (client: Pick<PrismaService, "auditLog">): FileAuditLogPort => client;
  const f = fixture();
  assert.equal(typeof acceptProduction, "function");
  const record: Prisma.AuditLogUncheckedCreateInput = fileAuditRecord(fileAuditContext(base), { status: "success", result: null });
  assert.equal(record.module, "files");
  assert.equal(f.records.length, 0);
});

test("extra caller path/method/query/body/namespace and identity fields never enter the audit", async () => {
  const f = fixture();
  const input = { ...base, path: secret, method: "DELETE", namespace: secret, query: { token: secret }, body: secret,
    userId: resourceId, userName: secret, workspaceId: resourceId, requestSummary: { content: secret } };
  const result = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(result, "toJSON", { get: () => { throw new Error("Do not serialize the result"); } });
  assert.equal(await f.service.execute(input, async () => result), result);
  assert.equal(f.records[0].path, "/api/client/files/:id");
  assert.equal(f.records[0].method, "GET");
  assert.equal(f.records[0].userId, null);
  assert.deepEqual(Object.keys(f.records[0]).sort(), ["module", "action", "status", "resourceType", "resourceId", "userId", "workspaceId", "method", "path", "errorMessage", "requestSummary"].sort());
  assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
});

for (const unsafe of [undefined, "", "opaque-request-id", "a".repeat(64), "eyJhbGciOiJIUzI1NiJ9.payload.signature", secret, "\r\nSet-Cookie: token=x", "https://private.invalid/file", "../private/file"]) {
  test(`unsafe/opaque correlation ${JSON.stringify(unsafe)?.slice(0, 45)} is never stored`, async () => {
    const f = fixture();
    await f.service.execute({ ...base, correlationId: unsafe }, async () => undefined);
    assert.equal(f.records[0].requestSummary.correlationId, "unavailable");
  });
}

test("opaque core request correlation remains queryable by digest without storing its raw value", async () => {
  const f = fixture();
  const opaque = "b4-files-cc123456-1234-4123-8123-123456789012-download";
  await f.service.execute({ ...base, correlationId: opaque }, async () => undefined);
  assert.equal(f.records[0].requestSummary.correlationId, "unavailable");
  assert.equal(f.records[0].requestSummary.correlationIdHash, createHash("sha256").update(opaque).digest("hex"));
  assert.ok(!JSON.stringify(f.records).includes(opaque));
});

test("normal browser UUID correlation keeps its existing exact value without a second lookup field", async () => {
  const f = fixture();
  await f.service.execute(base, async () => undefined);
  assert.equal(f.records[0].requestSummary.correlationId, correlationId);
  assert.equal(Object.hasOwn(f.records[0].requestSummary, "correlationIdHash"), false);
});

for (const unsafe of [undefined, "", actorId, "not-a-uuid", "aa123456-1234-0123-8123-123456789012", "aa123456-1234-4123-7123-123456789012", `${resourceId}?token=secret`, secret]) {
  test(`unsafe resource ${JSON.stringify(unsafe)?.slice(0, 45)} is omitted while the owner error is preserved`, async () => {
    const f = fixture();
    const error = new NotFoundException(secret);
    assert.equal(await rejected(f.service.execute({ ...base, resourceId: unsafe }, async () => { throw error; })), error);
    assert.equal(f.records[0].resourceId, null);
    assert.equal(f.records[0].status, "failed");
    assert.equal(f.records[0].path, "/api/client/files/:id");
    assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
  });
}

test("UUID actor identities are preserved and client actors are never written as Admin userId", async () => {
  for (const actorKind of ["client", "admin"] as const) {
    const f = fixture();
    await f.service.execute({ ...base, actorKind, actorId: resourceId.toUpperCase() }, async () => null);
    assert.equal(f.records[0].requestSummary.actorId, resourceId.toUpperCase());
    assert.equal(f.records[0].userId, actorKind === "admin" ? resourceId.toUpperCase() : null);
  }
});

test("list ignores a caller resource and returned item IDs; download never reads returned IDs", async () => {
  const f = fixture();
  const result = { items: [{ id: uploadedResourceId, objectKey: secret }], total: 1 };
  Object.defineProperty(result, "id", { get: () => { throw new Error(secret); } });
  assert.equal(await f.service.execute({ ...base, action: "list" }, async () => result), result);
  assert.equal(f.records[0].resourceId, null);
  assert.equal(await f.service.execute(base, async () => result), result);
  assert.equal(f.records[1].resourceId, resourceId);
});

for (const result of [null, undefined, "private", [], { id: actorId }, { id: secret }, { nested: { id: uploadedResourceId } }]) {
  test(`upload result without an own safe UUID (${typeof result}) does not leak or invent a resource`, async () => {
    const f = fixture();
    assert.equal(await f.service.execute({ ...base, action: "upload" }, async () => result), result);
    assert.equal(f.records[0].resourceId, null);
    assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
  });
}

test("upload id getters, inherited IDs and hostile proxies cannot expose resource data or change success", async () => {
  const getter = Object.defineProperty({}, "id", { get: () => { throw new Error(secret); } });
  const proxy = new Proxy({}, { getOwnPropertyDescriptor: () => { throw new Error(secret); } });
  for (const result of [getter, proxy, Object.create({ id: uploadedResourceId }) as object]) {
    const f = fixture();
    assert.equal(await f.service.execute({ ...base, action: "upload" }, async () => result), result);
    assert.equal(f.records[0].resourceId, null);
    assert.equal(f.records[0].status, "success");
  }
});

const statusCases = [
  [400, "invalid_request"], [401, "access_denied"], [403, "access_denied"], [404, "file_not_found"],
  [405, "invalid_request"], [406, "invalid_request"], [408, "request_timeout"], [409, "file_conflict"],
  [410, "file_not_found"], [413, "invalid_request"], [415, "invalid_request"], [422, "invalid_request"],
  [429, "rate_limited"], [500, "file_operation_failed"], [502, "file_service_unavailable"],
  [503, "file_service_unavailable"], [504, "file_service_unavailable"],
] as const;
for (const [status, classification] of statusCases) {
  test(`execute stores only the approved classification and HTTP ${status} from a hostile exception body`, async () => {
    const f = fixture();
    const error = new HttpException({ message: secret, token: secret, sql: secret, objectKey: secret }, status, { cause: new Error(secret) });
    Object.defineProperty(error, "message", { get: () => { throw new Error("Message must not be inspected"); } });
    assert.equal(await rejected(f.service.execute(base, async () => { throw error; })), error);
    assert.equal(f.records[0].errorMessage, classification);
    assert.equal(f.records[0].requestSummary.httpStatus, status);
    assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
  });
}

for (const status of [200, 302, 418, 599, -503, NaN, Infinity]) {
  test(`unapproved exception HTTP status ${status} becomes the fixed 500 category`, async () => {
    const f = fixture();
    const error = new HttpException(secret, status);
    assert.equal(await rejected(f.service.execute(base, async () => { throw error; })), error);
    assert.equal(f.records[0].errorMessage, "file_operation_failed");
    assert.equal(f.records[0].requestSummary.httpStatus, 500);
  });
}

test("unknown/primitive failures and throwing status accessors never expose message/status/stack", async () => {
  const hostile = Object.defineProperties({}, {
    message: { get: () => { throw new Error(secret); } },
    status: { get: () => { throw new Error(secret); } },
    stack: { get: () => { throw new Error(secret); } },
  });
  const exception = new HttpException(secret, 404);
  exception.getStatus = () => { throw new Error(secret); };
  for (const error of [hostile, exception, new Error(secret), secret, null, undefined, 404]) {
    const f = fixture();
    assert.equal(await rejected(f.service.execute(base, async () => { throw error; })), error);
    assert.equal(f.records[0].errorMessage, "file_operation_failed");
    assert.equal(f.records[0].requestSummary.httpStatus, 500);
    assert.ok(!JSON.stringify(f.records).includes("SYNTHETIC-CANARY"));
  }
});

test("a pending successful audit prevents the result/bytes from reaching the caller", async () => {
  const audit = deferred<unknown>();
  const entered = deferred<void>();
  const f = fixture(async () => { entered.resolve(); return audit.promise; });
  const bytes = Buffer.from(secret);
  let sent = false;
  const pending = f.service.execute(base, async () => ({ bytes })).then(result => { sent = true; return result; });
  await entered.promise;
  assert.equal(sent, false);
  assert.equal(f.records.length, 1);
  audit.resolve(null);
  assert.equal((await pending).bytes, bytes);
  assert.equal(sent, true);
});

test("a pending failed audit also completes before the owner error is rethrown", async () => {
  const audit = deferred<unknown>();
  const entered = deferred<void>();
  const f = fixture(async () => { entered.resolve(); return audit.promise; });
  const original = new NotFoundException(secret);
  let observed = false;
  const pending = f.service.execute(base, async () => { throw original; }).catch(error => { observed = true; throw error; });
  await entered.promise;
  assert.equal(observed, false);
  audit.resolve(null);
  assert.equal(await rejected(pending), original);
});

for (const operationFails of [false, true]) {
  test(`audit persistence failure after ${operationFails ? "failed" : "successful"} operation is a fixed 503, with no retry, second audit or response bytes`, async () => {
    const f = fixture(async () => { throw new Error(secret); });
    let calls = 0;
    let sent = false;
    const original = new NotFoundException(secret);
    const pending = f.service.execute(base, async () => { calls++; if (operationFails) throw original; return { bytes: Buffer.from(secret) }; })
      .then(result => { sent = true; return result; });
    assertUnavailable(await rejected(pending));
    assert.equal(calls, 1);
    assert.equal(sent, false);
    assert.equal(f.records.length, 1);
    assert.equal(f.records[0].status, operationFails ? "failed" : "success");
  });
}

test("a synchronous Prisma delegate failure is also a sanitized 503", async () => {
  const service = new FileAccessAuditService({ auditLog: { create: () => { throw secret; } } });
  assertUnavailable(await rejected(service.execute(base, async () => resourceId)));
});

test("audit failure may follow an already completed upload; it does not claim rollback or retry owner work", async () => {
  const f = fixture(async () => { throw new Error(secret); });
  const completed: string[] = [];
  assertUnavailable(await rejected(f.service.execute({ ...base, action: "upload" }, async () => {
    completed.push(uploadedResourceId);
    return { id: uploadedResourceId };
  })));
  assert.deepEqual(completed, [uploadedResourceId]);
  assert.equal(f.records[0].resourceId, uploadedResourceId);
});

test("input is snapshotted before operation await and cannot be redirected by a caller mutation", async () => {
  const operation = deferred<{ id: string }>();
  const f = fixture();
  const input = { ...base };
  const pending = f.service.execute(input, () => operation.promise);
  Object.assign(input, { action: "upload", actorKind: "admin", actorId: uploadedResourceId, projectId: "foreign-project", correlationId: uploadedResourceId, resourceId: uploadedResourceId });
  operation.resolve({ id: uploadedResourceId });
  await pending;
  assert.equal(f.records[0].action, "download");
  assert.equal(f.records[0].userId, null);
  assert.equal(f.records[0].resourceId, resourceId);
  assert.deepEqual(f.records[0].requestSummary, { correlationId, projectId: "aij-itrade", actorKind: "client", actorId, method: "GET", path: "/api/client/files/:id" });
});

for (const override of [{ action: "delete" }, { actorKind: "member" }, { actorId: secret }, { actorId: "" }, { projectId: secret }, { projectId: "a".repeat(49) }]) {
  test(`malformed trusted audit context ${Object.keys(override)[0]} fails closed before calling owner work`, async () => {
    const f = fixture();
    let calls = 0;
    assertUnavailable(await rejected(f.service.execute({ ...base, ...override } as FileAuditInput, async () => { calls++; })));
    assert.equal(calls, 0);
    assert.equal(f.records.length, 0);
  });
}

test("pure helpers do not mutate trusted context, error or operation result", () => {
  const input = Object.freeze({ ...base });
  const result = Object.freeze({ id: uploadedResourceId, originalName: secret });
  const error = Object.freeze(new NotFoundException(secret));
  const context = fileAuditContext(input);
  assert.ok(Object.isFrozen(context));
  assert.deepEqual(fileAuditFailure(error), { httpStatus: 404, errorMessage: "file_not_found" });
  assert.equal(fileAuditRecord(context, { status: "success", result }).resourceId, resourceId);
  assert.equal(input.resourceId, resourceId);
  assert.equal(result.originalName, secret);
  assert.equal(error.message, secret);
});
