import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { BUSINESS_AUDIT_KINDS, type AuditOwnerRow, type BusinessAuditKind } from "../enterprise-business-audit/contracts";
import { sampleRow } from "../enterprise-business-audit/generate-contract-samples";
import type { BusinessAuditTrustedScope } from "../enterprise-business-audit/owner.port";
import { leadCsv } from "../leads/leads-csv";
import { auditExportQuery } from "./dto";
import { EnterpriseAuditExportService } from "./enterprise-audit-export.service";
import { generateAuditExportSamples, sampleExportQuery } from "./generate-contract-samples";
import type { EnterpriseAuditExportOwner } from "./owner.port";
import { AUDIT_EXPORT_COLUMNS } from "./serializer";

const request = { user: { id: "sysuser-sample" } } as AdminRequest;
const scope = { tx: {}, projectId: "project-sample", workspaceId: "workspace-sample", enterpriseId: "enterprise-sample",
  actorSysUserId: "sysuser-sample", correlationId: "request-cid" } as BusinessAuditTrustedScope;
function fixture(count = 1, kind: BusinessAuditKind = "marketing-task") {
  const events: string[] = [], queries: unknown[] = [];
  let committed = false, failure = "";
  let rows: AuditOwnerRow[] = Array.from({ length: count }, (_, i) => ({ ...sampleRow(kind), id: "audit-" + String(i).padStart(4, "0") }));
  const owner: EnterpriseAuditExportOwner = {
    directory: async (_r, k) => { events.push("directory:" + k); if (failure) throw new ForbiddenException(); return { projectId: scope.projectId, enterprises: [{ id: scope.enterpriseId, name: "Synthetic enterprise", synthetic: true }] }; },
    run: async (r, selection, operation) => {
      assert.equal(r, request); assert.deepEqual(selection, { kind, enterpriseId: scope.enterpriseId, action: "audit-export" });
      events.push("authorize"); if (failure === "pre") throw new ForbiddenException();
      const result = await operation(scope); events.push("reauthorize");
      if (failure === "post") throw new ForbiddenException();
      events.push("audit"); if (failure === "audit") throw new ServiceUnavailableException();
      events.push("commit"); if (failure === "commit") throw new ServiceUnavailableException();
      committed = true; return result;
    },
    listInTransaction: async (s, k, q) => { assert.equal(s, scope); assert.equal(k, kind); queries.push(q); events.push("query");
      return { total: count, items: rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize) }; },
  };
  return { owner, service: new EnterpriseAuditExportService(owner), events, queries, committed: () => committed,
    fail: (step: string) => { failure = step; }, rows: (value: AuditOwnerRow[]) => { rows = value; } };
}
test("export DTO requires explicit bounded from/to, exact selectors and no client pagination or scope", () => {
  assert.ok(Object.isFrozen(auditExportQuery(sampleExportQuery)));
  assert.equal(auditExportQuery({ ...sampleExportQuery, from: "2026-11-24T08:00:00+08:00" }).from, sampleExportQuery.from);
  const noFrom = Object.fromEntries(Object.entries(sampleExportQuery).filter(([key]) => key !== "from"));
  const noTo = Object.fromEntries(Object.entries(sampleExportQuery).filter(([key]) => key !== "to"));
  for (const q of [noFrom, noTo, null, [], { ...sampleExportQuery, from: undefined }, { ...sampleExportQuery, to: null },
    ...[{ page: 1 }, { pageSize: 500 }, { workspaceId: "other" }, { projectId: "other" }, { actorId: "other" }, { where: {} },
      { from: "2026-09-01T00:00:00Z" }, { to: sampleExportQuery.from }, { from: "2026-02-30T00:00:00Z" },
      { from: "2026-11-24" }, { status: "pending" }, { resourceId: "*" }].map(extra => ({ ...sampleExportQuery, ...extra }))]) {
    assert.throws(() => auditExportQuery(q), BadRequestException);
  }
});
for (const kind of Object.keys(BUSINESS_AUDIT_KINDS) as BusinessAuditKind[]) test(`${kind}: original projection, fixed eight columns and committed artifact`, async () => {
  const f = fixture(1, kind), original = sampleRow(kind);
  f.rows([{ ...original, id: "audit-0000", actorId: "contact@example.invalid", correlationId: "unsafe\nCID",
    requestSummary: { prompt: "SECRET_PROMPT", token: "SECRET_TOKEN" }, stack: "SECRET_STACK", email: "SECRET_EMAIL" } as AuditOwnerRow]);
  const result = await f.service.export(request, kind, sampleExportQuery);
  assert.equal(f.committed(), true); assert.deepEqual(f.events, ["authorize", "query", "reauthorize", "audit", "commit"]);
  assert.equal(result.csv, leadCsv([AUDIT_EXPORT_COLUMNS, ["audit-0000", "2026-11-30T08:30:00.000Z", "ai-itrade-business", original.action, "success", "", original.resourceId, ""]]));
  assert.doesNotMatch(JSON.stringify(result), /SECRET|contact@|requestSummary|sourceRecordId|identityType|resourceType/);
  assert.equal(result.total, 1); assert.deepEqual(result.scope, { ...sampleExportQuery, kind });
});
test("zero and exact 500 rows succeed, original 50-row pages share one transaction and exact filters", async () => {
  const empty = fixture(0); assert.equal((await empty.service.export(request, "marketing-task", sampleExportQuery)).csv, leadCsv([AUDIT_EXPORT_COLUMNS]));
  const f = fixture(500), query = { ...sampleExportQuery, status: "success", resourceId: "marketing-task-sample", correlationId: "cid-sample" } as const;
  const value = await f.service.export(request, "marketing-task", query);
  assert.equal(value.total, 500); assert.equal(f.queries.length, 10);
  f.queries.forEach((q, i) => assert.deepEqual(q, { ...query, page: i + 1, pageSize: 50 }));
  assert.equal(value.csv.split("\r\n").length, 502);
});
test("501 rows reject before more pages or success audit, never truncate", async () => {
  const f = fixture(501); await assert.rejects(f.service.export(request, "marketing-task", sampleExportQuery), ConflictException);
  assert.deepEqual(f.events, ["authorize", "query"]); assert.equal(f.committed(), false);
});
test("pre/post authorization, audit persistence and commit failure return no artifact", async () => {
  for (const step of ["pre", "post", "audit", "commit"]) {
    const f = fixture(); f.fail(step); let artifact: unknown;
    await assert.rejects(f.service.export(request, "marketing-task", sampleExportQuery).then(value => { artifact = value; }));
    assert.equal(artifact, undefined); assert.equal(f.committed(), false);
  }
});
test("the export promise stays unresolved until the original transaction commits", async () => {
  const f = fixture(); let release!: () => void, entered!: () => void, visible = false;
  const gate = new Promise<void>(resolve => { release = resolve; }), waiting = new Promise<void>(resolve => { entered = resolve; });
  const original = f.owner.run.bind(f.owner);
  f.owner.run = async (r, s, op) => { const value = await original(r, s, op); entered(); await gate; return value; };
  const work = f.service.export(request, "marketing-task", sampleExportQuery).then(value => { visible = true; return value; });
  await waiting; assert.equal(visible, false); release(); assert.equal((await work).total, 1); assert.equal(visible, true);
});
test("a changed exact total across pages rejects and CSV order is stable by descending time and ascending ID", async () => {
  const f = fixture(51), list = f.owner.listInTransaction.bind(f.owner);
  f.owner.listInTransaction = async (s, k, q) => { const value = await list(s, k, q); return q.page === 2 ? { ...value, total: 50 } : value; };
  await assert.rejects(f.service.export(request, "marketing-task", sampleExportQuery), ServiceUnavailableException);
  assert.equal(f.committed(), false);
  const sorted = fixture(3), row = sampleRow("marketing-task");
  sorted.rows([{ ...row, id: "audit-z" }, { ...row, id: "audit-earlier", createdAt: "2026-11-29T08:30:00.000Z" }, { ...row, id: "audit-a" }]);
  const csv = (await sorted.service.export(request, "marketing-task", sampleExportQuery)).csv;
  assert.deepEqual(csv.split("\r\n").slice(1, -1).map(line => line.split(",")[0]), ['"audit-a"', '"audit-z"', '"audit-earlier"']);
});
test("scope/status/action/time/object mismatch, missing pages and duplicate IDs fail closed", async () => {
  for (const patch of [{ sourceEnterpriseId: "foreign" }, { sourceKind: "trade-document" }, { action: "marketing-task.secret" },
    { module: "auth" }, { status: "unknown" }, { createdAt: sampleExportQuery.to }, { resourceType: "auth" }, { resourceId: "bad\nID" }]) {
    const f = fixture(); f.rows([{ ...sampleRow("marketing-task"), ...patch } as AuditOwnerRow]);
    await assert.rejects(f.service.export(request, "marketing-task", sampleExportQuery)); assert.equal(f.committed(), false);
  }
  const missing = fixture(51); missing.rows([sampleRow("marketing-task")]);
  await assert.rejects(missing.service.export(request, "marketing-task", sampleExportQuery), ServiceUnavailableException);
  const duplicate = fixture(2); duplicate.rows([sampleRow("marketing-task"), sampleRow("marketing-task")]);
  await assert.rejects(duplicate.service.export(request, "marketing-task", sampleExportQuery), ServiceUnavailableException);
});
test("directory delegates selected kind with original serialization and no arbitrary selector", async () => {
  const f = fixture(); assert.equal((await f.service.directory(request, "trade-document", {})).kind, "trade-document");
  await assert.rejects(f.service.directory(request, "trade-document", { enterpriseId: "forged" }));
  f.fail("pre"); await assert.rejects(f.service.directory(request, "trade-document", {}), ForbiddenException);
});
test("formula, newline and quote escaping is the original CSV helper behavior", () => {
  assert.equal(leadCsv([["=SUM(1,2)", " +1", "-2", "@x", "\tcell", "line1\r\nline2", 'a"b']]),
    '\ufeff"\'=SUM(1,2)","\' +1","\'-2","\'@x","\'\tcell","line1\nline2","a""b"\r\n');
});
test("actual producer samples match production serializer, envelope and error filter", async () => {
  assert.deepEqual(JSON.parse(readFileSync(join(__dirname, "contract-samples.json"), "utf8")), await generateAuditExportSamples());
});
