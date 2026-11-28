import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { ServerResponse } from "node:http";
import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccess, BusinessScope, TradeDraft } from "../trade-documents/types";
import { parseCreateReport, parseReportQuery } from "./dto";
import { REPORT_TITLE, type TradeReportSnapshot } from "./types";
import { TradeReportsService } from "./trade-reports.service";
import { TradeReportsController } from "./trade-reports.controller";

// Target port/SQL substitutes only. Real original gate, PG constraints and HTTP are root acceptance.
type Call = { sql: string; values: unknown[] };
type Row = { id: string; recordId: string; sourceRevision: number; snapshot: TradeReportSnapshot; createdBy: string; createdAt: Date };
const draft = (text = "已保存版本一原文"): TradeDraft => ({ documentType: "contract", text,
  fields: [{ id: "amount", label: "金额", value: "100 USD", provenance: "manual" }] });
const request = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } } as unknown as ClientRequest;
const input = (sourceRevision = 1) => ({ enterpriseId: "enterprise-1", sourceRevision });
function bound(call: Call, marker: string) {
  const index = call.sql.indexOf(marker);
  assert.notEqual(index, -1, marker);
  return call.values[call.sql.slice(0, index).split("?").length - 1];
}
function fixture() {
  const queries: Call[] = [], writes: Call[] = [], gates: { action: string; selection: Parameters<BusinessAccess["run"]>[2] }[] = [];
  const reports = new Map<string, Row>(), versions = new Map([[1, draft()], [2, draft("已保存版本二原文")]]);
  let exists = true, denied = false, fileMode = false;
  let commit = async () => {};
  const tx = {
    $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = "sql" in sql ? { sql: sql.sql, values: sql.values } : { sql: sql.join("?"), values };
      queries.push(call);
      if (call.sql.includes("SELECT r.id FROM")) return exists && call.values.at(-1) === "record-1" ? [{ id: "record-1" }] : [];
      if (call.sql.includes("SELECT d.record_id")) return exists && call.values[0] === "record-1" ? [{ recordId: "record-1" }] : [];
      if (call.sql.includes("FROM ai_itrade_trade_document_version")) {
        const revision = Number(call.values[1]);
        return versions.has(revision) ? [{ recordId: "record-1", enterpriseId: "enterprise-1", enterpriseName: "创建时企业名称", synthetic: true,
          sourceMode: fileMode ? "file" : "text", draft: versions.get(revision), step: 2, revision, actorMemberId: "source-actor", createdAt: new Date("2026-11-27T00:00:00Z") }] : [];
      }
      let rows = [...reports.values()].filter(row => row.recordId === bound(call, "p.record_id = ?"));
      if (call.sql.includes("p.id = ?")) rows = rows.filter(row => row.id === bound(call, "p.id = ?"));
      if (call.sql.includes("p.source_revision = ?")) rows = rows.filter(row => row.sourceRevision === bound(call, "p.source_revision = ?"));
      if (call.sql.includes("COUNT(*)")) return [{ total: BigInt(rows.length) }];
      return rows;
    },
    $executeRaw: async (sql: TemplateStringsArray, ...values: unknown[]) => {
      writes.push({ sql: sql.join("?"), values });
      const [id, recordId, revision, , snapshot, createdBy, createdAt] = values;
      reports.set(String(id), { id: String(id), recordId: String(recordId), sourceRevision: Number(revision),
        snapshot: JSON.parse(String(snapshot)), createdBy: String(createdBy), createdAt: createdAt as Date });
      return 1;
    },
  };
  const scope: BusinessScope = { tx: tx as unknown as Prisma.TransactionClient, projectId: "project-1", enterpriseId: "enterprise-1", workspaceId: "workspace-1",
    memberId: "member-1", role: "user", recordVisibility: "own-or-assigned", synthetic: true };
  const access: BusinessAccess = { run: async (_request, action, selection, operation) => {
    gates.push({ action, selection }); if (denied) throw new ForbiddenException();
    const before = new Map(reports);
    try { const result = await operation(scope); await commit(); return result; }
    catch (error) { reports.clear(); before.forEach((row, id) => reports.set(id, row)); throw error; }
  } };
  const service = new TradeReportsService(access, new ConfigService({ webUrl: "http://localhost:3655" }));
  return { service, scope, reports, versions, queries, writes, gates, setExists: (value: boolean) => { exists = value; },
    setDenied: () => { denied = true; }, setFile: () => { fileMode = true; }, setCommit: (value: () => Promise<void>) => { commit = value; } };
}

test("DTO strictly accepts only enterprise selector and safe integer saved source revision; query reuses B6", () => {
  assert.deepEqual(parseCreateReport(input()), input());
  for (const field of ["snapshot", "ownerMemberId", "projectId", "fileAssetId", "createdBy", "format", "formatVersion"]) {
    assert.throws(() => parseCreateReport({ ...input(), [field]: "forged" }), BadRequestException);
  }
  for (const sourceRevision of [0, -1, 1.1, "1", null, Infinity, 2_147_483_648, undefined]) assert.throws(() => parseCreateReport({ ...input(), sourceRevision }), BadRequestException);
  for (const enterpriseId of ["", "../other", {}, ["enterprise-1"]]) assert.throws(() => parseCreateReport({ ...input(), enterpriseId }), BadRequestException);
  assert.equal(parseReportQuery({ enterpriseId: "enterprise-1", page: "2", pageSize: "10" }, true).page, 2);
  assert.throws(() => parseReportQuery({ enterpriseId: "enterprise-1", snapshot: {} }), BadRequestException);
  assert.throws(() => parseReportQuery({ enterpriseId: "enterprise-1", pageSize: "101" }, true), BadRequestException);
});

test("selected historical source is saved exactly; source edits never mutate report, repeated create reuses original id/creator/time", async () => {
  const f = fixture();
  const first = await f.service.create(request, "record-1", input(1));
  assert.equal(first.sourceRevision, 1); assert.equal(first.snapshot.source.draft.text, "已保存版本一原文");
  assert.equal(first.snapshot.source.versionActorMemberId, "source-actor");
  assert.equal(first.snapshot.enterprise.name, "创建时企业名称"); assert.equal(first.synthetic, true);
  assert.equal(first.title, REPORT_TITLE);
  f.versions.set(1, draft("后续源改动")); f.scope.memberId = "member-2";
  first.snapshot.source.draft.text = "客户端本地更改";
  const repeated = await f.service.create(request, "record-1", input(1));
  assert.equal(repeated.id, first.id); assert.equal(repeated.createdAt, first.createdAt); assert.equal(repeated.createdBy, "member-1");
  assert.equal(repeated.snapshot.source.draft.text, "已保存版本一原文"); assert.equal(f.writes.length, 1);
  const second = await f.service.create(request, "record-1", input(2));
  assert.notEqual(second.id, first.id); assert.equal(second.snapshot.source.draft.text, "已保存版本二原文");
  const old = await f.service.read(request, "record-1", first.id, { enterpriseId: "enterprise-1" });
  assert.equal(old.snapshot.source.draft.text, "已保存版本一原文"); assert.equal(f.writes.length, 2);
  assert.ok(f.writes.every(call => call.sql.startsWith("INSERT INTO ai_itrade_trade_document_report")));
});

test("create/list/read/export all delegate fixed event and original record selection without create admission", async () => {
  const f = fixture();
  const report = await f.service.create(request, "record-1", input());
  const query = { enterpriseId: "enterprise-1" };
  const page = await f.service.list(request, "record-1", { ...query, page: "1", pageSize: "20" });
  assert.equal(page.items.length, 1); assert.equal(page.total, 1); assert.ok(!("snapshot" in page.items[0]));
  await f.service.read(request, "record-1", report.id, query);
  const file = await f.service.export(request, "record-1", report.id, query);
  assert.deepEqual(f.gates.map(gate => [gate.action, gate.selection.event]), [
    ["operate", "trade-document.report-create"], ["view", "trade-document.report-list"],
    ["view", "trade-document.report-read"], ["export", "trade-document.report-export"],
  ]);
  for (const gate of f.gates) assert.deepEqual(Object.keys(gate.selection).sort(), ["enterpriseId", "event", "kind", "recordId"]);
  assert.ok(f.gates.every(gate => gate.selection.recordId === "record-1" && gate.selection.kind === "trade-document"));
  assert.equal(file.originalName, `trade-review-${report.id}.json`);
  assert.equal(JSON.parse(file.bytes.toString()).snapshot.source.draft.text, "已保存版本一原文");
});

test("absent persisted source version cannot create from current draft, no business write occurs", async () => {
  const f = fixture(); await assert.rejects(f.service.create(request, "record-1", input(9)), NotFoundException);
  assert.equal(f.writes.length, 0);
});

test("origin/strict body rejection occurs inside original gate before any SQL", async () => {
  for (const headers of [{}, { origin: "https://foreign.invalid" }, { origin: "http://localhost:3655", "sec-fetch-site": "cross-site" }]) {
    const f = fixture(); await assert.rejects(f.service.create({ headers } as ClientRequest, "record-1", input()), ForbiddenException);
    assert.equal(f.gates.length, 1); assert.equal(f.queries.length, 0);
  }
  const f = fixture(); await assert.rejects(f.service.create(request, "record-1", { ...input(), snapshot: {} }), BadRequestException);
  assert.equal(f.gates.length, 1); assert.equal(f.queries.length, 0);
});

test("all report reads repeat original SQL scope and record filtering; ordinary user enterprise flag never grants whole enterprise", async () => {
  const f = fixture(); const report = await f.service.create(request, "record-1", input());
  f.scope.recordVisibility = "enterprise";
  await f.service.read(request, "record-1", report.id, { enterpriseId: "enterprise-1" });
  const queries = f.queries.filter(call => call.sql.includes("r.owner_member_id"));
  assert.ok(queries.length >= 4);
  for (const call of queries) {
    assert.ok(call.sql.includes("r.project_id = ?") && call.sql.includes("r.enterprise_id = ?") && call.sql.includes("a.record_id = r.id"));
    assert.ok(call.values.includes("project-1") && call.values.includes("enterprise-1") && call.values.includes("member-1"));
    assert.ok(call.values.includes(false), "user cannot grant enterprise visibility by an inconsistent flag");
  }
  f.scope.role = "operator";
  await f.service.list(request, "record-1", { enterpriseId: "enterprise-1" });
  assert.ok(f.queries.at(-1)!.values.includes(true));
});

test("foreign report id under a visible document and foreign document path never return a report", async () => {
  const f = fixture(); const report = await f.service.create(request, "record-1", input());
  await assert.rejects(f.service.read(request, "record-1", "report-foreign", { enterpriseId: "enterprise-1" }), NotFoundException);
  await assert.rejects(f.service.export(request, "record-other", report.id, { enterpriseId: "enterprise-1" }), NotFoundException);
  await assert.rejects(f.service.list(request, "record-other", { enterpriseId: "enterprise-1" }), NotFoundException);
  const read = f.queries.find(call => call.values.includes("report-foreign"))!;
  assert.ok(read.values.includes("record-1")); assert.ok(read.sql.includes("p.id = ?") && read.sql.includes("p.record_id = ?"));
});

test("authorization is reevaluated for every historical operation; gate failure prevents report/file work", async () => {
  const f = fixture(); const report = await f.service.create(request, "record-1", input());
  const before = f.queries.length; f.setDenied();
  for (const call of [() => f.service.create(request, "record-1", input()), () => f.service.list(request, "record-1", { enterpriseId: "enterprise-1" }),
    () => f.service.read(request, "record-1", report.id, { enterpriseId: "enterprise-1" }), () => f.service.export(request, "record-1", report.id, { enterpriseId: "enterprise-1" })]) await assert.rejects(call(), ForbiddenException);
  assert.equal(f.queries.length, before); assert.equal(f.reports.size, 1);
});

test("file report contains only controlled original-document reference and no file identity/key/bytes/URL", async () => {
  const f = fixture(); f.setFile();
  const report = await f.service.create(request, "record-1", input());
  assert.deepEqual(report.snapshot.source.originalFile, { recordId: "record-1", access: "original-document-file-endpoint", status: "requires-original-file-authorization" });
  const file = await f.service.export(request, "record-1", report.id, { enterpriseId: "enterprise-1" });
  assert.doesNotMatch(file.bytes.toString(), /fileAssetId|objectKey|https?:|base64/);
  assert.ok(f.queries.every(call => !call.sql.includes("file_asset")));
});

test("fixed response projection excludes unexpected stored nested fields and row properties", async () => {
  const f = fixture(); const report = await f.service.create(request, "record-1", input());
  const row = f.reports.get(report.id)!;
  Object.assign(row, { internalSecret: "hidden" });
  Object.assign(row.snapshot, { internalSecret: "hidden" });
  Object.assign(row.snapshot.enterprise, { internalSecret: "hidden" });
  Object.assign(row.snapshot.source, { internalSecret: "hidden", objectKey: "hidden" });
  const file = await f.service.export(request, "record-1", report.id, { enterpriseId: "enterprise-1" });
  assert.doesNotMatch(file.bytes.toString(), /internalSecret|objectKey|hidden/);
});

test("failed success audit/commit rolls report insertion back in transaction contract", async () => {
  const f = fixture(); f.setCommit(async () => { throw new Error("audit unavailable"); });
  await assert.rejects(f.service.create(request, "record-1", input()), /audit unavailable/);
  assert.equal(f.reports.size, 0);
});

test("controller sets no headers/body until gate commit and emits application/json with .json only after", async () => {
  const f = fixture(); const report = await f.service.create(request, "record-1", input());
  let release!: () => void;
  f.setCommit(() => new Promise<void>(resolve => { release = resolve; }));
  const headers: Record<string, unknown> = {}, sent: Buffer[] = [];
  const response = { setHeader: (key: string, value: unknown) => { headers[key] = value; }, end: (bytes: Buffer) => { sent.push(bytes); } } as unknown as ServerResponse;
  const pending = new TradeReportsController(f.service).export(request, "record-1", report.id, { enterpriseId: "enterprise-1" }, response);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(headers, {}); assert.equal(sent.length, 0);
  release(); await pending;
  assert.equal(headers["Content-Type"], "application/json"); assert.match(String(headers["Content-Disposition"]), /\.json"$/);
  assert.equal(headers["Content-Length"], sent[0].length);
});

test("audit rejection exports zero headers and zero bytes even after bytes are constructed in transaction", async () => {
  const f = fixture(); const report = await f.service.create(request, "record-1", input());
  f.setCommit(async () => { throw new Error("audit unavailable"); });
  const effects: string[] = [];
  const response = { setHeader: () => effects.push("header"), end: () => effects.push("bytes") } as unknown as ServerResponse;
  await assert.rejects(new TradeReportsController(f.service).export(request, "record-1", report.id, { enterpriseId: "enterprise-1" }, response), /audit unavailable/);
  assert.deepEqual(effects, []);
});
