import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { ServerResponse } from "node:http";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccess, BusinessScope, TradeDraft } from "../trade-documents/types";
import { parseCreateReport, parseReportQuery } from "./dto";
import { AI_REPORT_TITLE, REPORT_TITLE, type TradeReportSnapshot } from "./types";
import type { RecognitionSourceRow } from "./recognition-source";
import { TradeReportsService } from "./trade-reports.service";
import { TradeReportsController } from "./trade-reports.controller";

// Target port/SQL substitutes only. Real original gate, PG constraints and HTTP are root acceptance.
type Call = { sql: string; values: unknown[] };
type Row = { id: string; recordId: string; sourceRevision: number; formatVersion: number; snapshot: TradeReportSnapshot; createdBy: string; createdAt: Date; analysisId?: string | null; analysisRevision?: number | null };
type Recognition = RecognitionSourceRow & { projectId: string; enterpriseId: string; recordId: string; workspaceId: string };
const draft = (text = "已保存版本一原文"): TradeDraft => ({ documentType: "contract", text,
  fields: [{ id: "amount", label: "金额", value: "100 USD", provenance: "manual" }] });
const request = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } } as unknown as ClientRequest;
const input = (sourceRevision = 1) => ({ enterpriseId: "enterprise-1", sourceRevision });
function bound(call: Call, marker: string) {
  const index = call.sql.indexOf(marker);
  assert.notEqual(index, -1, marker);
  return call.values[call.sql.slice(0, index).split("?").length - 1];
}
function fixture(analyses?: ConstructorParameters<typeof TradeReportsService>[2]) {
  const queries: Call[] = [], writes: Call[] = [], gates: { action: string; selection: Parameters<BusinessAccess["run"]>[2] }[] = [];
  const reports = new Map<string, Row>(), versions = new Map([[1, draft()], [2, draft("已保存版本二原文")]]);
  const recognitions: Recognition[] = [];
  let exists = true, denied = false, fileMode = false;
  let commit = async () => {};
  const tx = {
    $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const query = "sql" in sql ? sql : Prisma.sql(sql, ...values);
      const call = { sql: query.sql, values: query.values };
      queries.push(call);
      if (call.sql.includes("SELECT r.id FROM")) return exists && call.values.at(-1) === "record-1" ? [{ id: "record-1" }] : [];
      if (call.sql.includes("SELECT d.record_id")) return exists && call.values[0] === "record-1" ? [{ recordId: "record-1" }] : [];
      if (call.sql.includes("FROM ai_itrade_trade_document_version")) {
        const revision = Number(call.values[call.values.indexOf("record-1") + 1]);
        return versions.has(revision) ? [{ recordId: "record-1", enterpriseId: "enterprise-1", enterpriseName: "创建时企业名称", synthetic: true,
          sourceMode: fileMode ? "file" : "text", filename: fileMode ? "synthetic-trade.pdf" : null, draft: versions.get(revision), step: 2, revision, actorMemberId: "source-actor", createdAt: new Date("2026-11-27T00:00:00Z") }] : [];
      }
      if (call.sql.includes("FROM ai_itrade_trade_recognition g")) return recognitions
        .filter(row => row.projectId === bound(call, "g.project_id = ?") && row.enterpriseId === bound(call, "g.enterprise_id = ?")
          && row.recordId === bound(call, "g.record_id = ?")
          && row.review !== null && row.reviewedRevision <= Number(bound(call, "g.reviewed_revision <= ?")))
        .sort((a, b) => b.reviewedRevision - a.reviewedRevision || b.id.localeCompare(a.id)).slice(0, 1)
        .map(row => ({ ...row, bindingValid: row.bindingValid && row.workspaceId === bound(call, "g.workspace_id = ?") }));
      let rows = [...reports.values()].filter(row => row.recordId === bound(call, "p.record_id = ?"));
      if (call.sql.includes("p.id = ?")) rows = rows.filter(row => row.id === bound(call, "p.id = ?"));
      if (call.sql.includes("p.source_revision = ?")) rows = rows.filter(row => row.sourceRevision === bound(call, "p.source_revision = ?"));
      if (call.sql.includes("p.format_version = ?")) rows = rows.filter(row => row.formatVersion === bound(call, "p.format_version = ?"));
      if (call.sql.includes("p.analysis_id = ?") && bound(call, "p.analysis_id = ?") != null) rows = rows.filter(row => row.analysisId === bound(call, "p.analysis_id = ?") && row.analysisRevision === bound(call, "p.analysis_revision = ?"));
      if (call.sql.includes("COUNT(*)")) return [{ total: BigInt(rows.length) }];
      return rows;
    },
    $executeRaw: async (sql: TemplateStringsArray, ...values: unknown[]) => {
      writes.push({ sql: sql.join("?"), values });
      const [id, recordId, revision, formatVersion, snapshot, createdBy, createdAt, analysisId, analysisRevision] = values;
      reports.set(String(id), { id: String(id), recordId: String(recordId), sourceRevision: Number(revision),
        formatVersion: Number(formatVersion), snapshot: JSON.parse(String(snapshot)), createdBy: String(createdBy), createdAt: createdAt as Date,
        analysisId: analysisId as string | null, analysisRevision: analysisRevision as number | null });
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
  const service = new TradeReportsService(access, new ConfigService({ webUrl: "http://localhost:3655", projectId: "ai-itrade" }), analyses);
  return { service, scope, reports, versions, recognitions, queries, writes, gates, setExists: (value: boolean) => { exists = value; },
    setDenied: () => { denied = true; }, setFile: () => { fileMode = true; }, setCommit: (value: () => Promise<void>) => { commit = value; } };
}

function analysisReader() {
  const item = { id: "amount-check", kind: "observation" as const, title: "人工核对", detail: "请按原文核实" };
  const value = { id: "analysis-1", sourceRevision: 1, runId: "run-1", traceId: "trace-1", promptVersion: "itrade-trade-analysis/v1" as const,
    source: { revision: 1, draft: draft() }, suggestion: { documentType: "contract" as const, summary: "待人工核实",
      items: [{ ...item, quote: "已保存", occurrence: 1, start: 0, end: 3 }] },
    review: { revision: 1, summary: "人工确认摘要", items: [item], confirmedBy: "member-1", confirmedAt: "2026-11-29T00:00:00.000Z" } };
  const calls: unknown[][] = [];
  return { value, calls, port: { readConfirmedInScope: async (...args: Parameters<NonNullable<ConstructorParameters<typeof TradeReportsService>[2]>["readConfirmedInScope"]>) => {
    calls.push(args); return structuredClone(value);
  } } };
}

test("v3 uses original authorized transaction, exact saved source, immutable review and original export owner", async () => {
  const reader = analysisReader(), f = fixture(reader.port), body = { ...input(), analysisId: "analysis-1", analysisRevision: 1 };
  const result = await f.service.create(request, "record-1", body);
  assert.equal(result.snapshot.formatVersion, 3); assert.equal(result.analysisId, "analysis-1");
  assert.equal(reader.calls[0][0], f.scope); assert.deepEqual(reader.calls[0].slice(1), ["record-1", "analysis-1", 1]);
  assert.equal("source" in (result.snapshot.formatVersion === 3 ? result.snapshot.analysis : {}), false);
  assert.equal((await f.service.create(request, "record-1", body)).id, result.id); assert.equal(f.writes.length, 1);
  const exported = await f.service.export(request, "record-1", result.id, { enterpriseId: "enterprise-1" });
  assert.deepEqual(JSON.parse(exported.bytes.toString()), result);
  reader.value.review.revision = 2; reader.value.review.summary = "下一人工版本";
  const second = await f.service.create(request, "record-1", { ...body, analysisRevision: 2 });
  assert.notEqual(second.id, result.id);
  assert.deepEqual(await f.service.read(request, "record-1", result.id, { enterpriseId: "enterprise-1" }), result);
});

test("v3 refuses source revision or field mismatch without writes; no substitution of current saved revision", async () => {
  for (const mismatch of ["revision", "fields"] as const) {
    const reader = analysisReader(), f = fixture(reader.port);
    if (mismatch === "revision") reader.value.source.revision = 2;
    else reader.value.source.draft.fields[0].value = "forged";
    await assert.rejects(f.service.create(request, "record-1", { ...input(), analysisId: "analysis-1", analysisRevision: 1 }), ConflictException);
    assert.equal(f.writes.length, 0);
  }
});

test("v3 report write rolls back when original gate audit commit fails", async () => {
  const reader = analysisReader(), f = fixture(reader.port); f.setCommit(async () => { throw new Error("original audit failed"); });
  await assert.rejects(f.service.create(request, "record-1", { ...input(), analysisId: "analysis-1", analysisRevision: 1 }), /original audit failed/);
  assert.equal(f.reports.size, 0);
});

test("DTO strictly accepts only enterprise selector and safe integer saved source revision; query reuses B6", () => {
  assert.deepEqual(parseCreateReport(input()), input());
  for (const field of ["snapshot", "recognition", "recognitionId", "suggestion", "review", "runId", "traceId", "ownerMemberId", "projectId", "fileAssetId", "createdBy", "format", "formatVersion"]) {
    assert.throws(() => parseCreateReport({ ...input(), [field]: "forged" }), BadRequestException);
  }
  for (const sourceRevision of [0, -1, 1.1, "1", null, Infinity, 2_147_483_648, undefined]) assert.throws(() => parseCreateReport({ ...input(), sourceRevision }), BadRequestException);
  for (const enterpriseId of ["", "../other", {}, ["enterprise-1"]]) assert.throws(() => parseCreateReport({ ...input(), enterpriseId }), BadRequestException);
  assert.equal(parseReportQuery({ enterpriseId: "enterprise-1", page: "2", pageSize: "10" }, true).page, 2);
  assert.throws(() => parseReportQuery({ enterpriseId: "enterprise-1", snapshot: {} }), BadRequestException);
  assert.throws(() => parseReportQuery({ enterpriseId: "enterprise-1", pageSize: "101" }, true), BadRequestException);
});

function accepted(overrides: Partial<Recognition> = {}): Recognition {
  const original = draft("合同 金额 100 USD"), reviewed = draft(original.text);
  reviewed.fields[0].value = "200 USD";
  return { id: "recognition-1", projectId: "project-1", enterpriseId: "enterprise-1", recordId: "record-1", workspaceId: "workspace-1",
    runId: "run-1", traceId: "trace-1", promptVersion: "itrade-trade-recognition/v1", sourceRevision: 1, reviewedRevision: 2,
    suggestion: { documentType: "contract", summary: "模型摘要", fields: [{ id: "amount", label: "金额", value: "100 USD", quote: "100 USD", occurrence: 1, start: 6, end: 13 }] },
    review: { documentType: "contract", summary: "人工摘要", fields: [{ id: "amount", label: "金额", value: "200 USD" }] },
    sourceDraft: original, reviewedDraft: reviewed, bindingValid: true, reviewerMemberId: "reviewer-1", reviewedActorMemberId: "reviewer-1", parseErrorCode: null, ...overrides };
}
function withRecognition() {
  const f = fixture(), row = accepted(); f.recognitions.push(row);
  f.versions.set(1, row.sourceDraft as TradeDraft); f.versions.set(2, row.reviewedDraft as TradeDraft);
  return f;
}

test("v2 creates immutable whitelisted AI/human snapshot and returns actual version/title in list/read/export", async () => {
  const f = withRecognition(), report = await f.service.create(request, "record-1", input(2));
  assert.equal(report.formatVersion, 2); assert.equal(report.title, AI_REPORT_TITLE);
  assert.equal(report.snapshot.formatVersion, 2);
  if (report.snapshot.formatVersion !== 2) throw new Error("Expected v2");
  const r = report.snapshot.recognition;
  assert.deepEqual(Object.keys(r), ["id", "runId", "traceId", "promptVersion", "sourceRevision", "reviewedRevision", "appliesToSelectedRevision", "suggestion", "review"]);
  assert.equal(r.appliesToSelectedRevision, true); assert.equal(r.suggestion.fields[0].value, "100 USD");
  assert.equal(r.review.fields[0].value, "200 USD"); assert.equal(report.snapshot.source.draft.fields[0].value, "200 USD");
  const page = await f.service.list(request, "record-1", { enterpriseId: "enterprise-1" });
  assert.equal(page.items[0].formatVersion, 2); assert.equal(page.items[0].title, AI_REPORT_TITLE);
  const query = { enterpriseId: "enterprise-1" };
  const file = await f.service.export(request, "record-1", report.id, query);
  assert.equal(file.bytes.toString(), JSON.stringify(report, null, 2) + "\n");
  assert.equal(file.originalName, `trade-review-${report.id}.json`);
  Object.assign(f.recognitions[0], { privateSnapshot: { SecretRef: "hidden" }, rawHeaders: "hidden" });
  const again = await f.service.create(request, "record-1", input(2));
  assert.deepEqual(again, report); assert.equal(f.writes.length, 1);
  (f.recognitions[0].review as { summary: string }).summary = "后续变动";
  assert.equal((await f.service.export(request, "record-1", report.id, query)).bytes.toString(), file.bytes.toString());
  assert.doesNotMatch(file.bytes.toString(), /SecretRef|rawHeaders|privateSnapshot|reviewerMemberId|sourceDraft|bindingValid/);
});

test("nearest accepted source is selected by reviewed revision; later human version is explicitly historical, older manual version stays v1", async () => {
  const f = withRecognition();
  const laterDraft = draft("合同 金额 100 USD"); laterDraft.fields[0].value = "300 USD";
  f.versions.set(3, laterDraft);
  const old = await f.service.create(request, "record-1", input(1)); assert.equal(old.formatVersion, 1);
  const later = await f.service.create(request, "record-1", input(3));
  assert.equal(later.snapshot.formatVersion, 2);
  if (later.snapshot.formatVersion !== 2) throw new Error("Expected v2");
  assert.equal(later.snapshot.recognition.reviewedRevision, 2); assert.equal(later.snapshot.recognition.appliesToSelectedRevision, false);
  assert.equal(later.snapshot.source.draft.fields[0].value, "300 USD");
  const newer = accepted({ id: "recognition-new", sourceRevision: 3, reviewedRevision: 4, sourceDraft: laterDraft });
  f.recognitions.push(newer); f.versions.set(4, newer.reviewedDraft as TradeDraft);
  const latest = await f.service.create(request, "record-1", input(4));
  if (latest.snapshot.formatVersion !== 2) throw new Error("Expected v2");
  assert.equal(latest.snapshot.recognition.id, "recognition-new");
  assert.equal(latest.snapshot.recognition.appliesToSelectedRevision, true);
});

test("a corrupt nearest accepted source cannot fall back to an older valid recognition", async () => {
  const f = withRecognition(); f.versions.set(4, draft());
  f.recognitions.push(accepted({ id: "recognition-corrupt", sourceRevision: 3, reviewedRevision: 4, bindingValid: false }));
  await assert.rejects(f.service.create(request, "record-1", input(4)), ConflictException);
  assert.equal(f.writes.length, 0);
});

test("unreviewed suggestion, parse failures and foreign project/enterprise/record never become accepted report sources", async () => {
  for (const change of [{ review: null }, { review: null, parseErrorCode: "RECOGNITION_OUTPUT_INVALID", suggestion: null },
    { projectId: "foreign" }, { enterpriseId: "foreign" }, { recordId: "foreign" }, { reviewedRevision: 3 }]) {
    const f = fixture(); f.recognitions.push(accepted(change));
    assert.equal((await f.service.create(request, "record-1", input(2))).formatVersion, 1);
  }
  const f = withRecognition(); await f.service.create(request, "record-1", input(2));
  const sql = f.queries.find(call => call.sql.includes("FROM ai_itrade_trade_recognition g"))!;
  for (const clause of ["g.project_id = ?", "g.enterprise_id = ?", "g.record_id = ?", "g.workspace_id = ?", "ar.workspace_id = g.workspace_id", "ar.member_id = g.requester_member_id",
    "ar.agent_code = 'itrade-trade-recognition-v1'", "t.job_id = ar.job_id", "t.project_id = g.project_id", "t.status = 'succeeded'", "ar.status = 'succeeded'", "ORDER BY g.reviewed_revision DESC"]) assert.ok(sql.sql.includes(clause), clause);
});

test("invalid accepted model/review/reference fails closed before INSERT, never silently becomes v1", async () => {
  const base = accepted(), suggestion = base.suggestion as Record<string, unknown>, review = base.review as Record<string, unknown>;
  const cases: Partial<Recognition>[] = [{ bindingValid: false }, { workspaceId: "foreign" }, { runId: null }, { traceId: null }, { promptVersion: "foreign" },
    { parseErrorCode: "RECOGNITION_OUTPUT_INVALID" }, { sourceRevision: 2 }, { reviewerMemberId: null }, { reviewedActorMemberId: "foreign" },
    { sourceDraft: draft("伪造原文") }, { reviewedDraft: draft("被篡改人工版") }, { suggestion: null }, { review: {} },
    { suggestion: { ...suggestion, privateSnapshot: "forged" } }, { review: { ...review, fields: [{ id: "amount", label: "金额", value: "forged" }] } },
    { suggestion: { ...suggestion, fields: [{ id: "amount", label: "金额", value: "100 USD", quote: "100 USD", occurrence: 2, start: 6, end: 13 }] } }];
  for (const change of cases) {
    const f = fixture(); f.recognitions.push(accepted(change));
    await assert.rejects(f.service.create(request, "record-1", input(2)), ConflictException, JSON.stringify(change));
    assert.equal(f.writes.length, 0); assert.equal(f.reports.size, 0);
  }
});

test("different report format versions have independent idempotency and immutable old v1 bytes", async () => {
  const f = fixture(); const query = { enterpriseId: "enterprise-1" };
  const v1 = await f.service.create(request, "record-1", input(2));
  delete f.reports.get(v1.id)!.snapshot.source.filename;
  const before = await f.service.export(request, "record-1", v1.id, query);
  const row = accepted(); f.recognitions.push(row); f.versions.set(1, row.sourceDraft as TradeDraft); f.versions.set(2, row.reviewedDraft as TradeDraft);
  const v2 = await f.service.create(request, "record-1", input(2));
  assert.notEqual(v2.id, v1.id); assert.equal(v2.formatVersion, 2); assert.equal(f.reports.size, 2);
  assert.equal((await f.service.create(request, "record-1", input(2))).id, v2.id);
  assert.deepEqual((await f.service.list(request, "record-1", query)).items.map(row => row.formatVersion).sort(), [1, 2]);
  assert.equal((await f.service.export(request, "record-1", v1.id, query)).bytes.toString(), before.bytes.toString());
  // Exact legacy reconstruction, including JSON key insertion order (not a real B7 database hash claim).
  const expected = { id: v1.id, recordId: "record-1", enterpriseId: "enterprise-1", sourceRevision: 2, format: "json", formatVersion: 1,
    title: REPORT_TITLE, synthetic: true, createdBy: "member-1", createdAt: v1.createdAt, snapshot: {
      title: REPORT_TITLE, format: "json", formatVersion: 1, enterprise: { id: "enterprise-1", name: "创建时企业名称", synthetic: true },
      source: { recordId: "record-1", sourceRevision: 2, sourceMode: "text", versionActorMemberId: "source-actor", versionCreatedAt: "2026-11-27T00:00:00.000Z",
        step: 2, draft: draft("已保存版本二原文"), originalFile: null }, createdBy: "member-1", createdAt: v1.createdAt } };
  assert.equal(before.bytes.toString(), JSON.stringify(expected, null, 2) + "\n");
});

test("unknown/mismatched stored versions and illegal stored v2 source reject list/detail/export", async () => {
  for (const mutate of [(row: Row) => { row.formatVersion = 3; }, (row: Row) => { row.snapshot.formatVersion = 1; },
    (row: Row) => { if (row.snapshot.formatVersion === 2) row.snapshot.recognition.runId = "../foreign"; },
    (row: Row) => { row.snapshot.title = REPORT_TITLE; }]) {
    const f = withRecognition(), report = await f.service.create(request, "record-1", input(2)); mutate(f.reports.get(report.id)!);
    await assert.rejects(f.service.list(request, "record-1", { enterpriseId: "enterprise-1" }), ConflictException);
    await assert.rejects(f.service.read(request, "record-1", report.id, { enterpriseId: "enterprise-1" }), ConflictException);
    await assert.rejects(f.service.export(request, "record-1", report.id, { enterpriseId: "enterprise-1" }), ConflictException);
  }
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
  const metadata = f.queries.find(call => call.sql.includes("LEFT JOIN file_asset"))!;
  assert.ok(metadata.sql.includes("f.owner_id = r.owner_member_id") && metadata.sql.includes("f.project_id = ?"));
  assert.ok(metadata.values.includes("ai-itrade"));
  assert.equal(report.snapshot.source.filename, "synthetic-trade.pdf");
  assert.doesNotMatch(metadata.sql, /object_key|storage_key|public_url/);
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
test("Word uses original export gate and emits no headers or bytes before audit commit, or after rejection", async () => {
  const state = fixture(), report = await state.service.create(request, "record-1", input());
  let release!: () => void;
  state.setCommit(() => new Promise<void>(resolve => { release = resolve; }));
  const headers: Record<string, unknown> = {}, sent: Buffer[] = [];
  const response = { setHeader: (key: string, value: unknown) => { headers[key] = value; }, end: (bytes: Buffer) => { sent.push(bytes); } } as unknown as ServerResponse;
  const pending = new TradeReportsController(state.service).word(request, "record-1", report.id, { enterpriseId: "enterprise-1" }, response);
  await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(headers, {}); assert.equal(sent.length, 0);
  release(); await pending;
  assert.equal(headers["Content-Type"], "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(sent[0].subarray(0, 2).toString(), "PK"); assert.equal(state.gates.at(-1)!.action, "export");
  for (const rejection of [new ForbiddenException(), new Error("audit unavailable")]) {
    state.setCommit(async () => { throw rejection; });
    const effects: string[] = [], deniedResponse = { setHeader: () => effects.push("header"), end: () => effects.push("bytes") } as unknown as ServerResponse;
    await assert.rejects(new TradeReportsController(state.service).word(request, "record-1", report.id, { enterpriseId: "enterprise-1" }, deniedResponse));
    assert.deepEqual(effects, []);
  }
});
