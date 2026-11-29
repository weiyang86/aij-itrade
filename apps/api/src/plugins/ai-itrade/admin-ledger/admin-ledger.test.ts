import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, NotFoundException, ServiceUnavailableException, ValidationPipe } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { LEDGER_PERMISSION, type AdminBusinessAccess, type AdminBusinessScope, type LedgerKind } from "./access.port";
import { AdminLedgerService } from "./admin-ledger.service";
import { ITRADE_ADMIN_LEDGER_ENTRY, MarketingLedgerController, TradeLedgerController } from "./admin-ledger.controller";
import { directoryQuery, LedgerQuery, ledgerQuery } from "./dto";
import { reportMetadata } from "./report-metadata";

const request = { user: { id: "sys-A" } } as AdminRequest;
const q = { enterpriseId: "enterprise-A" };
test("actual global pipe retains raw query so module DTO rejects unknown authority fields", async () => {
  const global = new ValidationPipe({ whitelist: true, transform: true });
  for (const controller of [MarketingLedgerController, TradeLedgerController]) {
    for (const [method, index] of [["list", 1], ["detail", 2], ["audit", 2]] as const) {
      const metatype = Reflect.getMetadata("design:paramtypes", controller.prototype, method)[index];
      assert.equal(metatype, Object);
      const input = await global.transform({ enterpriseId: "enterprise-A", workspaceId: "forged" }, { type: "query", metatype });
      assert.throws(() => ledgerQuery(input), BadRequestException);
    }
  }
});
const row = () => ({ id: "record-A", title: "保存记录", enterpriseId: "enterprise-A", enterpriseName: "授权企业", ownerMemberId: "member-A",
  synthetic: true, revision: 3, createdAt: new Date("2026-11-28T00:00:00Z"), updatedAt: new Date("2026-11-28T00:01:00Z") });
type Sql = { sql: string; values: unknown[] };
function fixture(replies: unknown[], failCommit = false) {
  const calls: Sql[] = [], selections: Parameters<AdminBusinessAccess["run"]>[1][] = [], directories: string[] = [];
  const tx = { async $queryRaw(sql: Sql) {
    assert.ok(sql && typeof sql.sql === "string" && Array.isArray(sql.values), "real Prisma SQL object");
    calls.push(sql); assert.ok(replies.length, "unexpected query"); const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  } } as unknown as Prisma.TransactionClient;
  const scope: AdminBusinessScope = { tx, projectId: "project-trusted", workspaceId: "workspace-trusted", enterpriseId: "enterprise-A", actorSysUserId: "sys-A", correlationId: "cid-A" };
  const access: AdminBusinessAccess = {
    async directory(req, permission) { assert.equal(req, request); directories.push(permission); return { projectId: scope.projectId, enterprises: [{ id: "enterprise-A", name: "授权企业", synthetic: true }] }; },
    async run(req, selection, operation) {
      assert.equal(req, request); selections.push(selection); const result = await operation(scope);
      if (failCommit) throw new ServiceUnavailableException();
      return result;
    },
  };
  return { service: new AdminLedgerService(access), calls, selections, directories, unused: () => replies.length };
}
test("strict service DTO rejects unknown authority, duplicates, arrays and unbounded pagination", () => {
  assert.deepEqual({ ...ledgerQuery(q) }, { ...q, page: 1, pageSize: 20 });
  assert.equal(ledgerQuery({ ...q, page: "2", pageSize: "50" }).page, 2);
  for (const input of [null, [], {}, { ...q, enterpriseId: ["enterprise-A", "enterprise-B"] }, { ...q, enterpriseId: "A' OR 1=1" },
    ...["workspaceId", "actorSysUserId", "recordId", "kind", "permission", "ownerMemberId", "synthetic", "export"].map(key => ({ ...q, [key]: "injected" })),
    ...[0, -1, 1.5, true, "1e3", "1.0", "01", "", [], {}, 1000001].map(page => ({ ...q, page })),
    ...[0, -1, 51, true, "1e1"].map(pageSize => ({ ...q, pageSize }))]) assert.throws(() => ledgerQuery(input), BadRequestException);
  assert.doesNotThrow(() => directoryQuery({}));
  for (const input of [null, [], { projectId: "other" }, { enterpriseId: "enterprise-B" }]) assert.throws(() => directoryQuery(input), BadRequestException);
});
test("actual Nest ValidationPipe rejects unknown fields and accepts bounded string pagination", async () => {
  const pipe = new ValidationPipe({ expectedType: LedgerQuery, transform: true, whitelist: true, forbidNonWhitelisted: true });
  const result = await pipe.transform({ ...q, page: "2", pageSize: "50" }, { type: "query" });
  assert.equal(result.page, 2); assert.equal(result.pageSize, 50);
  await assert.rejects(pipe.transform({ ...q, workspaceId: "forged" }, { type: "query" }), BadRequestException);
});
for (const kind of ["marketing", "trade"] as const) {
  test(`${kind} directory delegates the exact function permission without inferring SuperAdmin scope`, async () => {
    const f = fixture([]); const result = await f.service.directory(request, kind, {});
    assert.deepEqual(f.directories, [LEDGER_PERMISSION[kind]]); assert.equal(result.enterprises.length, 1); assert.equal(f.calls.length, 0);
  });
  test(`${kind} list queries all authorized enterprise records with trusted project/Workspace, parameterized bounds and safe projection`, async () => {
    const f = fixture([[{ total: 1, items: [{ ...row(), secret: "MUST_NOT_LEAK", draft: { secret: true } }] }]]);
    const result = await f.service.list(request, kind, { ...q, page: "2", pageSize: "5" });
    assert.equal(result.page, 2); assert.equal(result.pageSize, 5); assert.equal(result.items[0].ownerMemberId, "member-A");
    assert.equal(JSON.stringify(result).includes("MUST_NOT_LEAK"), false); assert.equal("draft" in result.items[0], false);
    assert.deepEqual(f.selections, [{ enterpriseId: q.enterpriseId, permission: LEDGER_PERMISSION[kind], action: "list" }]);
    const sql = f.calls[0];
    for (const value of ["project-trusted", "enterprise-A", "workspace-trusted", kind === "marketing" ? "marketing-task" : "trade-document", 5]) assert.ok(sql.values.includes(value));
    assert.match(sql.sql, /e\.workspace_id = \?/); assert.match(sql.sql, /r\.status = 'active'/); assert.match(sql.sql, /e\.status = 'active'/);
    assert.ok(!sql.sql.includes("workspace-trusted")); assert.ok(!sql.sql.includes("owner_member_id ="));
    assert.ok(!sql.sql.includes("source_ref")); assert.ok(!sql.sql.includes("file_asset")); assert.equal(f.unused(), 0);
  });
  test(`${kind} detail verifies the record first and rebinds every saved history reference`, async () => {
    const item = { id: "source:1", type: "source-version", revision: 1, sourceRevision: 1, generationId: null,
      actorMemberId: "member-A", createdAt: row().createdAt, body: { text: "旧保存版本" }, extra: "PRIVATE" };
    const f = fixture([[row()], [{ total: 1, items: [item] }]]);
    const result = await f.service.detail(request, kind, "record-A", q);
    assert.equal(result.record.revision, 3); assert.equal(result.history.items[0].sourceRevision, 1);
    assert.equal(JSON.stringify(result).includes("PRIVATE"), false);
    assert.match(f.calls[0].sql, /FOR SHARE OF r, d/);
    const history = f.calls[1];
    const arms = kind === "marketing" ? 3 : 4;
    assert.equal((history.sql.match(/r\.status = 'active'/g) ?? []).length, arms);
    assert.equal((history.sql.match(/e\.workspace_id = \?/g) ?? []).length, arms);
    assert.equal(history.values.filter(value => value === "record-A").length, arms);
    assert.equal(history.values.filter(value => value === "enterprise-A").length, arms);
    assert.ok(!history.sql.includes("idempotency_key"));
    if (kind === "marketing") {
      assert.ok(!history.sql.includes("snapshot"));
      assert.match(history.sql, /v\.revision = g\.source_revision/); assert.match(history.sql, /g\.workspace_id = e\.workspace_id/);
      assert.match(history.sql, /g\.ai_run_id = z\.ai_run_id/); assert.match(history.sql, /g\.prompt_version = z\.prompt_version/);
      assert.match(history.sql, /ar\.status = 'unknown'/); assert.match(history.sql, /ar\.member_id = g\.requester_member_id/);
      assert.match(history.sql, /ar\.project_id = g\.project_id/); assert.match(history.sql, /ar\.workspace_id = g\.workspace_id/);
    } else {
      assert.match(history.sql, /v\.revision = p\.source_revision/);
      for (const version of [1, 2, 3]) assert.ok(history.sql.includes(`p.format_version = ${version}`));
      assert.match(history.sql, /av\.revision = p\.analysis_revision/);
      assert.match(history.sql, /g\.source_revision = v\.revision/);
      assert.match(history.sql, /g\.workspace_id = e\.workspace_id/);
      assert.match(history.sql, /g\.project_id = r\.project_id/);
      assert.match(history.sql, /g\.enterprise_id = r\.enterprise_id/);
      assert.match(history.sql, /rv\.revision = g\.reviewed_revision/);
      assert.match(history.sql, /sv\.revision = g\.source_revision/);
      assert.match(history.sql, /ar\.member_id = g\.requester_member_id/);
      assert.match(history.sql, /t\.job_id = ar\.job_id/);
      assert.match(history.sql, /\{analysis,review,revision\}/);
      assert.match(history.sql, /\{recognition,reviewedRevision\}/);
      assert.ok(!history.sql.includes("p.snapshot,") && !history.sql.includes("p.snapshot AS"));
      for (const forbidden of ["file_asset", "object_key", "storage_path", "download", "export", "suggestion", "draft->'text'"]) {
        // The existing source-version arm retains its source text; report arms never select it.
        assert.ok(!history.sql.split("UNION ALL").slice(1).join(" ").includes(forbidden));
      }
    }
    assert.equal(f.selections[0].recordId, "record-A");
  });
  test(`${kind} foreign enterprise/kind/record fails before any history or audit query`, async () => {
    for (const method of ["detail", "audit"] as const) {
      const f = fixture([[]]); await assert.rejects(f.service[method](request, kind, "record-foreign", q), NotFoundException);
      assert.equal(f.calls.length, 1); assert.ok(f.calls[0].values.includes("record-foreign"));
      assert.ok(f.calls[0].values.includes(kind === "marketing" ? "marketing-task" : "trade-document"));
      assert.match(f.calls[0].sql, /r\.enterprise_id = \?/); assert.match(f.calls[0].sql, /r\.project_id = \?/);
    }
  });
  test(`${kind} audit only exposes safe original association metadata after record validation`, async () => {
    const item = { id: "audit-A", correlationId: "cid-A", action: "trade-document.read", status: "success", actorId: "member-A",
      createdAt: row().createdAt, requestSummary: { Cookie: "SECRET" }, errorMessage: "SECRET", ip: "PRIVATE" };
    const f = fixture([[row()], [{ total: 1, items: [item] }]]);
    const result = await f.service.audit(request, kind, "record-A", q);
    assert.equal(result.items[0].correlationId, "cid-A"); assert.equal(JSON.stringify(result).includes("SECRET"), false);
    assert.equal(JSON.stringify(result).includes("PRIVATE"), false); assert.equal(f.calls.length, 2);
    const sql = f.calls[1];
    for (const key of ["workspace_id", "resource_type", "resource_id", "request_summary->>'projectId'", "request_summary->>'enterpriseId'"]) assert.ok(sql.sql.includes(key));
    assert.ok(!sql.sql.includes("a.request_summary,")); assert.ok(!sql.sql.includes("error_message"));
    assert.ok(!sql.sql.includes("user_name")); assert.ok(!sql.sql.includes("before_data"));
    assert.deepEqual(sql.values.slice(0, 5), ["workspace-trusted", kind === "marketing" ? "marketing-task" : "trade-document", "record-A", "project-trusted", "enterprise-A"]);
  });
}
test("invalid kind/record never reach the grant port or SQL", async () => {
  const f = fixture([]);
  assert.throws(() => f.service.list(request, "other" as LedgerKind, q), BadRequestException);
  assert.throws(() => f.service.detail(request, "marketing", "x' UNION", q), BadRequestException);
  assert.equal(f.selections.length, 0); assert.equal(f.calls.length, 0);
});

const recognitionRef = { id: "recognition-A", sourceRevision: 1, reviewedRevision: 2, runId: "recognition-run",
  traceId: "recognition-trace", promptVersion: "itrade-trade-recognition/v1" };
const analysisRef = { id: "analysis-A", revision: 1, sourceRevision: 3, runId: "analysis-run", traceId: "analysis-trace",
  promptVersion: "itrade-trade-analysis/v1", confirmedBy: "member-A" };
test("v1/v2/v3 report history whitelists saved references, preserving older source/manual versions without file or JSON leakage", async () => {
  for (const formatVersion of [1, 2, 3]) {
    const body = { reportId: "report-A", format: "json", formatVersion, recognition: { ...recognitionRef, privatePath: "SECRET" },
      analysis: { ...analysisRef, exportUrl: "SECRET" }, snapshot: { secret: "SECRET" }, storagePath: "SECRET" };
    const item = { id: "report:report-A", type: "report", revision: null, sourceRevision: 3, generationId: null,
      actorMemberId: "member-A", createdAt: row().createdAt, body };
    const f = fixture([[row()], [{ total: 1, items: [item] }]]);
    const result = await f.service.detail(request, "trade", "record-A", q), report = result.history.items[0];
    assert.equal(report.sourceRevision, 3); assert.equal(report.body.formatVersion, formatVersion);
    assert.equal(JSON.stringify(result).includes("SECRET"), false);
    assert.deepEqual(Object.keys(report.body).sort(), formatVersion === 1 ? ["format", "formatVersion", "reportId"]
      : formatVersion === 2 ? ["format", "formatVersion", "recognition", "reportId"] : ["analysis", "format", "formatVersion", "recognition", "reportId"]);
    if (formatVersion >= 2) assert.deepEqual(report.body.recognition, recognitionRef);
    if (formatVersion === 3) assert.deepEqual(report.body.analysis, analysisRef);
  }
});
test("malformed report references fail closed instead of inventing history or accepting another selected source", () => {
  const base = { reportId: "report-A", format: "json", formatVersion: 3, analysis: analysisRef };
  for (const body of [null, { ...base, formatVersion: 4 }, { ...base, formatVersion: "3" }, { ...base, format: "pdf" },
    { ...base, reportId: "../private" }, { ...base, analysis: { ...analysisRef, sourceRevision: 4 } },
    { ...base, analysis: { ...analysisRef, revision: 0 } }, { ...base, analysis: { ...analysisRef, promptVersion: "foreign" } },
    { ...base, formatVersion: 2 }, { ...base, recognition: { ...recognitionRef, reviewedRevision: 4 } },
    { ...base, recognition: { ...recognitionRef, runId: "../secret" } }]) {
    assert.throws(() => reportMetadata(body, 3), ServiceUnavailableException);
  }
});
test("storage/owner commit failures do not return fabricated empty pages or data", async () => {
  for (const reply of [new Error("DB_SECRET"), [], [{ total: 0, items: null }]]) {
    const f = fixture([reply]); await assert.rejects(f.service.list(request, "marketing", q));
  }
  const f = fixture([[{ total: 1, items: [row()] }]], true);
  await assert.rejects(f.service.list(request, "marketing", q), ServiceUnavailableException);
});
test("two fixed controllers declare only GET routes, per-kind permissions and original guards/filter", () => {
  for (const [controller, kind] of [[MarketingLedgerController, "marketing"], [TradeLedgerController, "trade"]] as const) {
    assert.equal(Reflect.getMetadata("path", controller), `plugins/ai-itrade/admin/ledger/${kind}`);
    assert.deepEqual(Reflect.getMetadata("__guards__", controller).map((item: { name: string }) => item.name), ["ITradePrivateGuard", "ITradeAdminGuard", "PluginEnabledGuard"]);
    assert.equal(Reflect.getMetadata("__exceptionFilters__", controller)[0].name, "ITradeExceptionFilter");
    for (const name of ["directory", "list", "detail", "audit"] as const) {
      const method = controller.prototype[name];
      assert.equal(Reflect.getMetadata("method", method), 0);
      assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, method), [LEDGER_PERMISSION[kind]]);
      assert.equal(Reflect.getMetadata(ITRADE_ADMIN_LEDGER_ENTRY, method).kind, kind);
      assert.deepEqual(Reflect.getMetadata("__headers__", method), [{ name: "Cache-Control", value: "private, no-store" }]);
    }
  }
});
