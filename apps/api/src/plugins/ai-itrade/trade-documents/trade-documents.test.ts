import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { ServerResponse } from "node:http";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { parseCreate, parseDelete, parseDraft, parseQuery, parseUpdate } from "./dto";
import { TradeDocumentsService } from "./trade-documents.service";
import { TradeDocumentsController } from "./trade-documents.controller";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import type { BusinessAccess, BusinessFiles, BusinessScope, TradeDraft } from "./types";

const draft = (): TradeDraft => ({ documentType: "contract", text: "人工合同原文", fields: [{ id: "amount", label: "金额", value: "100", provenance: "manual" }] });
const input = () => ({ enterpriseId: "enterprise-1", sourceMode: "text", draft: draft(), step: 2 });
const request = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } } as unknown as ClientRequest;
type SqlCall = { sql: string; values: unknown[] };
function sqlCall(sql: Prisma.Sql | TemplateStringsArray, values: unknown[]): SqlCall {
  return "sql" in sql ? { sql: sql.sql, values: sql.values } : { sql: sql.join("?"), values };
}
function row(overrides: Record<string, unknown> = {}) {
  return { id: "record-1", enterpriseId: "enterprise-1", ownerMemberId: "member-1", synthetic: false,
    createdAt: new Date("2026-11-28T00:00:00Z"), updatedAt: new Date("2026-11-28T00:00:00Z"), revision: 1,
    sourceMode: "text", draft: draft(), step: 2, fileAssetId: null as string | null, originalName: null as string | null,
    mimeType: null as string | null, size: null as number | null, fileStatus: null as string | null, ...overrides };
}
function fixture() {
  const queries: SqlCall[] = [], writes: SqlCall[] = [], gateCalls: { action: string; selection: Parameters<BusinessAccess["run"]>[2] }[] = [];
  let current = row();
  let exists = true;
  let inspected = 0, downloaded = 0;
  let commit: (() => Promise<void>) | undefined;
  const tx = {
    $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = sqlCall(sql, values); queries.push(call);
      if (call.sql.includes("COUNT(*)")) return [{ total: 1n }];
      if (call.sql.includes("SELECT r.id FROM")) return exists ? [{ id: current.id }] : [];
      if (call.sql.includes("FROM ai_itrade_trade_document_version")) return [{ revision: 1, draft: draft(), step: 2, actorMemberId: "member-1", createdAt: current.createdAt }];
      return exists ? [current] : [];
    },
    $executeRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = sqlCall(sql, values); writes.push(call);
      if (call.sql.includes("INSERT INTO ai_itrade_scoped_record")) current = { ...current, id: String(call.values[0]) };
      if (call.sql.includes("INSERT INTO ai_itrade_trade_document\n")) {
        current = { ...current, fileAssetId: call.values[1] as null | string, sourceMode: String(call.values[2]),
          draft: JSON.parse(String(call.values[3])), step: Number(call.values[4]) };
        if (current.fileAssetId) current = { ...current, originalName: "真实合同.pdf", mimeType: "application/pdf", size: 3, fileStatus: "active" };
      }
      if (call.sql.includes("UPDATE ai_itrade_trade_document SET")) current = { ...current, revision: Number(call.values[0]), draft: JSON.parse(String(call.values[1])), step: Number(call.values[2]) };
      return 1;
    }
  };
  const scope: BusinessScope = { tx: tx as unknown as Prisma.TransactionClient, projectId: "project-uuid", enterpriseId: "enterprise-1", workspaceId: "workspace-1",
    memberId: "member-1", role: "user", recordVisibility: "own-or-assigned", synthetic: false };
  const access: BusinessAccess = { run: async (_request, action, selection, operation) => {
    gateCalls.push({ action, selection });
    const result = await operation(scope);
    await commit?.();
    return result;
  } };
  const files: BusinessFiles = {
    inspectForAttach: async (receivedScope, id) => { inspected++; assert.equal(receivedScope, scope); return { id, originalName: "真实合同.pdf", mimeType: "application/pdf", size: 3, status: "active" }; },
    download: async (receivedScope, id, fileId) => { downloaded++; assert.equal(receivedScope, scope); assert.equal(id, current.id); assert.equal(fileId, current.fileAssetId);
      return { bytes: Buffer.from("pdf"), mimeType: "application/pdf", originalName: "真实合同.pdf" }; }
  };
  const service = new TradeDocumentsService(access, files, new ConfigService({ webUrl: "http://localhost:3655", projectId: "ai-itrade" }));
  return { service, scope, files, queries, writes, gateCalls, setRow: (value: Record<string, unknown>) => { current = row(value); },
    setExists: (value: boolean) => { exists = value; }, setCommit: (value: () => Promise<void>) => { commit = value; }, counts: () => ({ inspected, downloaded }) };
}

test("recursive DTO whitelist accepts only bounded manual content, source constraints and unique field ids", () => {
  assert.deepEqual(parseCreate(input()), input());
  assert.equal(parseCreate({ ...input(), sourceMode: "file", fileAssetId: "file-1", draft: { ...draft(), text: "" } }).fileAssetId, "file-1");
  for (const value of [
    { ...input(), ownerMemberId: "attacker" }, { ...input(), projectId: "other" }, { ...input(), fileAssetId: "file-1" },
    { ...input(), sourceMode: "file" }, { ...input(), draft: { ...draft(), text: " " } },
    { ...input(), draft: { ...draft(), summary: "fake" } }, { ...input(), step: 6 }, { ...input(), step: 2.5 }
  ]) assert.throws(() => parseCreate(value), BadRequestException);
  for (const field of [{ ...draft().fields[0], provenance: "provided" }, { ...draft().fields[0], sourceLabel: "AI" },
    { ...draft().fields[0], label: " " }, { ...draft().fields[0], value: " " }, { ...draft().fields[0], label: "x".repeat(81) },
    { ...draft().fields[0], value: "x".repeat(4001) }, { ...draft().fields[0], id: "" }]) {
    assert.throws(() => parseDraft({ ...draft(), fields: [field] }), BadRequestException);
  }
  assert.throws(() => parseDraft({ ...draft(), fields: [draft().fields[0], draft().fields[0]] }), BadRequestException);
  assert.throws(() => parseDraft({ ...draft(), fields: Array.from({ length: 51 }, (_, i) => ({ ...draft().fields[0], id: String(i) })) }), BadRequestException);
  assert.throws(() => parseDraft({ ...draft(), text: "x".repeat(100001) }), BadRequestException);
  assert.equal(parseDraft({ ...draft(), text: "中".repeat(100000) }).text.length, 100000);
  assert.throws(() => parseDraft({ ...draft(), documentType: { toString: () => "contract" } }), BadRequestException);
  assert.throws(() => parseDraft({ ...draft(), text: "null\0byte" }), BadRequestException);
});

test("PATCH forbids association/owner/source changes and query pagination is strictly bounded", () => {
  const patch = { enterpriseId: "enterprise-1", expectedRevision: 1, draft: draft(), step: 2 };
  for (const extra of [{ sourceMode: "file" }, { fileAssetId: "file-2" }, { ownerMemberId: "other" }, { actorMemberId: "other" }, { permission: "export" }]) {
    assert.throws(() => parseUpdate({ ...patch, ...extra }, "text"), BadRequestException);
  }
  for (const expectedRevision of [0, -1, 1.5, "1", 2147483647]) assert.throws(() => parseUpdate({ ...patch, expectedRevision }, "text"), BadRequestException);
  assert.deepEqual(parseQuery({ enterpriseId: "enterprise-1" }, true), { enterpriseId: "enterprise-1", page: 1, pageSize: 20 });
  for (const query of [{ page: "0" }, { pageSize: "101" }, { page: ["1"] }, { pageSize: "01" }, { workspaceId: "foreign" }]) assert.throws(() => parseQuery({ enterpriseId: "enterprise-1", ...query }, true), BadRequestException);
});
test("delete uses original operate record gate, origin, revision and lock order; only archives scoped record", async () => {
  const state = fixture();
  const result = await state.service.delete(request, "record-1", { enterpriseId: "enterprise-1", expectedRevision: 1 });
  assert.deepEqual(result, { id: "record-1", enterpriseId: "enterprise-1", revision: 1, status: "archived" });
  assert.deepEqual(state.gateCalls, [{ action: "operate", selection: { enterpriseId: "enterprise-1", kind: "trade-document", recordId: "record-1", event: "trade-document.delete" } }]);
  assert.match(state.queries[0].sql, /FOR UPDATE OF r/);
  assert.match(state.queries[1].sql, /FOR UPDATE OF d/);
  assert.equal(state.writes.length, 1);
  assert.match(state.writes[0].sql, /UPDATE ai_itrade_scoped_record r SET status='archived'/);
  assert.match(state.writes[0].sql, /owner_member_id.*|ai_itrade_record_assignment/s);
  assert.ok(state.writes[0].values.includes(state.scope.projectId));
  assert.ok(state.writes[0].values.includes(state.scope.enterpriseId));
  assert.deepEqual(state.counts(), { inspected: 0, downloaded: 0 });
  const conflict = fixture();
  await assert.rejects(conflict.service.delete(request, "record-1", { enterpriseId: "enterprise-1", expectedRevision: 2 }), ConflictException);
  assert.equal(conflict.writes.length, 0);
  const missing = fixture(); missing.setExists(false);
  await assert.rejects(missing.service.delete(request, "record-1", { enterpriseId: "enterprise-1", expectedRevision: 1 }), NotFoundException);
  assert.equal(missing.writes.length, 0);
  const foreign = fixture();
  await assert.rejects(foreign.service.delete(request, "record-1", { enterpriseId: "foreign", expectedRevision: 1 }), ForbiddenException);
  assert.equal(foreign.writes.length, 0);
  const origin = fixture();
  await assert.rejects(origin.service.delete({ ...request, headers: { origin: "https://foreign.test" } } as ClientRequest,
    "record-1", { enterpriseId: "enterprise-1", expectedRevision: 1 }), ForbiddenException);
  assert.equal(origin.queries.length, 0);
});
test("delete whitelist rejects caller status/identity and never reports success before original audit commit", async () => {
  assert.deepEqual(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, TradeDocumentsController.prototype.delete),
    { kind: "trade-document", action: "operate", event: "trade-document.delete" });
  const body = { enterpriseId: "enterprise-1", expectedRevision: 1 };
  for (const patch of [{ expectedRevision: "1" }, { expectedRevision: 0 }, { expectedRevision: 1.5 }, { status: "active" },
    { fileAssetId: "file-1" }, { actorMemberId: "member-2" }, { projectId: "foreign" }]) assert.throws(() => parseDelete({ ...body, ...patch }), BadRequestException);
  const state = fixture(); state.setCommit(async () => { throw new ForbiddenException(); });
  await assert.rejects(new TradeDocumentsController(state.service).delete(request, "record-1", body), ForbiddenException);
});

test("create derives scope owner/project/synthetic and UUID, binds raw text, creates initial version in the supplied transaction", async () => {
  const f = fixture();
  const body = input(); body.draft.text = "'); DROP TABLE file_asset; --";
  const result = await f.service.create(request, body);
  assert.match(result.id, /^[0-9a-f-]{36}$/);
  assert.equal(result.ownerMemberId, f.scope.memberId);
  assert.equal(result.revision, 1);
  assert.equal(f.writes.length, 3);
  const record = f.writes[0];
  assert.ok(record.values.includes(f.scope.projectId)); assert.ok(record.values.includes(f.scope.enterpriseId));
  assert.ok(record.values.includes(f.scope.memberId)); assert.ok(record.values.includes("trade-document:" + result.id));
  assert.ok(record.values.includes("urn:ai-itrade:trade-document:" + result.id));
  assert.ok(f.writes[1].values.includes(JSON.stringify(body.draft)));
  assert.ok(f.writes.every(call => !call.sql.includes("DROP TABLE")));
  assert.deepEqual(f.gateCalls[0], { action: "operate", selection: { enterpriseId: "enterprise-1", kind: "trade-document", event: "trade-document.create", create: true } });
  assert.deepEqual(f.counts(), { inspected: 0, downloaded: 0 });
});

test("file creation awaits real attachment validation and a rejected file leaves no business writes", async () => {
  const f = fixture();
  const result = await f.service.create(request, { ...input(), sourceMode: "file", fileAssetId: "file-1", draft: { ...draft(), text: "" } });
  assert.equal(result.file?.id, "file-1"); assert.equal(result.draft.text, "");
  assert.equal(f.counts().inspected, 1);
  const denied = fixture();
  denied.files.inspectForAttach = async () => { throw new NotFoundException({ code: "FILE_UNAVAILABLE" }); };
  await assert.rejects(denied.service.create(request, { ...input(), sourceMode: "file", fileAssetId: "foreign" }), NotFoundException);
  assert.equal(denied.writes.length, 0); assert.equal(denied.queries.length, 0);
});

test("trusted PDF composition uses the supplied original tx without a nested Gate and rejects mismatched enterprise", async () => {
  const f = fixture();
  const result = await f.service.createInTransaction(f.scope, { ...input(), sourceMode: "file", fileAssetId: "file-1" });
  assert.equal(f.gateCalls.length, 0); assert.equal(f.writes.length, 3);
  assert.equal(result.file?.id, "file-1"); assert.equal(result.draft.text, draft().text);
  assert.equal(result.revision, 1); assert.equal(result.ownerMemberId, f.scope.memberId);
  const denied = fixture();
  await assert.rejects(denied.service.createInTransaction(denied.scope, { ...input(), enterpriseId: "other" }), ForbiddenException);
  assert.equal(denied.writes.length, 0); assert.equal(denied.counts().inspected, 0);
});

test("all list SQL includes project/enterprise/kind and owner-or-assignment filtering before pagination", async () => {
  const f = fixture();
  const result = await f.service.list(request, { enterpriseId: "enterprise-1", page: "2", pageSize: "7" });
  assert.equal(result.total, 1); assert.equal(result.page, 2); assert.equal(result.pageSize, 7);
  for (const query of f.queries) {
    assert.match(query.sql, /r.project_id = \?/); assert.match(query.sql, /r.enterprise_id = \?/);
    assert.match(query.sql, /r.kind = 'trade-document'/); assert.match(query.sql, /r.owner_member_id = \?/);
    assert.match(query.sql, /EXISTS \(SELECT 1 FROM ai_itrade_record_assignment/);
    assert.ok(query.values.includes(false)); assert.ok(query.values.includes(f.scope.memberId));
    assert.ok(!query.sql.includes(f.scope.memberId));
  }
  assert.deepEqual(f.queries[1].values.slice(-2), [7, 7]);
  f.scope.recordVisibility = "enterprise";
  f.queries.length = 0;
  await f.service.list(request, { enterpriseId: "enterprise-1" });
  assert.ok(!f.queries[0].values.includes(true), "user role never becomes enterprise-wide from a conflicting visibility flag");
  f.scope.role = "operator"; f.queries.length = 0;
  await f.service.list(request, { enterpriseId: "enterprise-1" });
  assert.ok(f.queries[0].values.includes(true));
});

test("detail and version reads always pass recordId to the gate, lock scoped record before document, and return actor metadata", async () => {
  const f = fixture();
  const result = await f.service.read(request, "record-1", { enterpriseId: "enterprise-1" });
  assert.equal(result.createdAt, "2026-11-28T00:00:00.000Z");
  assert.match(f.queries[0].sql, /FOR SHARE OF r/); assert.match(f.queries[1].sql, /FOR SHARE OF d/);
  const versions = await f.service.versions(request, "record-1", { enterpriseId: "enterprise-1" });
  assert.equal(versions[0].actorMemberId, "member-1");
  assert.deepEqual(f.gateCalls.map(call => [call.action, call.selection.event, call.selection.recordId]), [
    ["view", "trade-document.read", "record-1"], ["view", "trade-document.versions", "record-1"]
  ]);
  f.setExists(false);
  await assert.rejects(f.service.read(request, "record-1", { enterpriseId: "enterprise-1" }), NotFoundException);
});

test("expectedRevision mismatch produces VERSION_CONFLICT without modifying either content or version", async () => {
  const f = fixture();
  f.setRow({ revision: 3 });
  await assert.rejects(f.service.update(request, "record-1", { enterpriseId: "enterprise-1", expectedRevision: 2, draft: draft(), step: 2 }), (error: unknown) => {
    assert.ok(error instanceof ConflictException);
    assert.equal(error.getStatus(), 409);
    assert.deepEqual(error.getResponse(), { code: "VERSION_CONFLICT" });
    return true;
  });
  assert.equal(f.writes.length, 0);
  assert.match(f.queries[0].sql, /FOR UPDATE OF r/); assert.match(f.queries[1].sql, /FOR UPDATE OF d/);
});

test("recognition review port appends inside the supplied owner transaction without nesting another access gate", async () => {
  const f = fixture(), updated = { ...draft(), fields: [{ id: "amount", label: "金额", value: "120", provenance: "manual" as const }] };
  const result = await f.service.appendReviewedVersion(f.scope, "record-1", { expectedRevision: 1, draft: updated, step: 3 });
  assert.equal(result.revision, 2); assert.deepEqual(result.draft, updated);
  assert.equal(f.gateCalls.length, 0, "outer recognition BusinessAccess owns admission, commit and audit");
  assert.equal(f.writes.length, 3); assert.ok(f.writes[2].values.includes(f.scope.memberId));
  assert.ok(f.queries.every(q => !q.sql.includes("BEGIN") && !q.sql.includes("COMMIT")));
  const conflict = fixture();
  await assert.rejects(conflict.service.appendReviewedVersion(conflict.scope, "record-1", { expectedRevision: 2, draft: updated, step: 3 }), ConflictException);
  assert.equal(conflict.writes.length, 0); assert.equal(conflict.gateCalls.length, 0);
  const denied = fixture(); denied.setExists(false);
  await assert.rejects(denied.service.appendReviewedVersion(denied.scope, "record-1", { expectedRevision: 1, draft: updated, step: 3 }), NotFoundException);
  assert.equal(denied.writes.length, 0);
});

test("update binds new content, increments revision and appends a new version without changing file or owner", async () => {
  const f = fixture();
  const updated = { ...draft(), text: "人工更正" };
  const result = await f.service.update(request, "record-1", { enterpriseId: "enterprise-1", expectedRevision: 1, draft: updated, step: 5 });
  assert.equal(result.revision, 2); assert.equal(result.draft.text, "人工更正");
  assert.equal(f.writes.length, 3);
  assert.deepEqual(f.writes[0].values.slice(0, 3), [2, JSON.stringify(updated), 5]);
  assert.ok(f.writes[2].values.includes(2)); assert.ok(f.writes[2].values.includes(f.scope.memberId));
  assert.ok(!f.writes[0].sql.includes("file_asset_id")); assert.ok(!f.writes[0].sql.includes("owner_member_id"));
  assert.equal(f.gateCalls[0].selection.event, "trade-document.update");
});

test("origin rejection runs within the gate and prevents any SQL or file action", async () => {
  for (const headers of [{ origin: "http://foreign.invalid" }, { origin: "http://localhost:3655", "sec-fetch-site": "cross-site" }, {}]) {
    const f = fixture();
    await assert.rejects(f.service.create({ headers } as unknown as ClientRequest, input()), ForbiddenException);
    assert.equal(f.gateCalls.length, 1); assert.equal(f.queries.length + f.writes.length, 0);
  }
});

test("download uses export, exact association and scope file port; text has FILE_UNAVAILABLE", async () => {
  const f = fixture();
  f.setRow({ sourceMode: "file", fileAssetId: "file-1", originalName: "合同.pdf", mimeType: "application/pdf", size: 3, fileStatus: "active" });
  const result = await f.service.download(request, "record-1", { enterpriseId: "enterprise-1" });
  assert.deepEqual(result.bytes, Buffer.from("pdf"));
  assert.equal(f.gateCalls[0].action, "export"); assert.equal(f.gateCalls[0].selection.event, "trade-document.download");
  assert.equal(f.gateCalls[0].selection.recordId, "record-1"); assert.equal(f.counts().downloaded, 1);
  f.setRow({ sourceMode: "text" });
  await assert.rejects(f.service.download(request, "record-1", { enterpriseId: "enterprise-1" }), NotFoundException);
  assert.equal(f.counts().downloaded, 1);
});

test("controller emits no bytes before gate commit, and emits none when success audit/commit rejects", async () => {
  const f = fixture();
  f.setRow({ sourceMode: "file", fileAssetId: "file-1" });
  let release!: () => void;
  f.setCommit(() => new Promise<void>(resolve => { release = resolve; }));
  const sent: unknown[] = [], headers: Record<string, unknown> = {};
  const response = { setHeader: (key: string, value: unknown) => { headers[key] = value; }, end: (bytes: unknown) => { sent.push(bytes); } } as unknown as ServerResponse;
  const controller = new TradeDocumentsController(f.service);
  const pending = controller.download(request, "record-1", { enterpriseId: "enterprise-1" }, response);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.counts().downloaded, 1); assert.equal(sent.length, 0); assert.deepEqual(headers, {});
  release(); await pending;
  assert.deepEqual(sent, [Buffer.from("pdf")]); assert.equal(headers["Content-Length"], 3);
  assert.match(String(headers["Content-Disposition"]), /attachment;/);
  sent.length = 0;
  f.setCommit(async () => { throw new Error("audit unavailable"); });
  await assert.rejects(controller.download(request, "record-1", { enterpriseId: "enterprise-1" }, response), /audit unavailable/);
  assert.equal(sent.length, 0);
});
