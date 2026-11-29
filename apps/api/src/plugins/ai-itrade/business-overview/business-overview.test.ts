import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import { BusinessOverviewService } from "./business-overview.service";
import { lockCohort } from "./cohort";
import { metricId, overviewQuery } from "./input";
import { DEFINITIONS, metricRows, TABLES } from "./metrics";
import { recognitionRows, validRecognitions, type RecognitionRow } from "./recognitions";
import { METRIC_IDS } from "./types";

const NOW = new Date("2026-11-29T00:00:00.000Z");
const query = { enterpriseId: "enterprise-A", days: "7", asOf: NOW.toISOString() };
const req = { headers: {} } as ClientRequest;
const installed = () => TABLES.map(name => ({ name, installed: true }));
const own = { id: "own-A", kind: "marketing-task", ownerMemberId: "member-A" } as const;
const assigned = { id: "assigned-B", kind: "trade-document", ownerMemberId: "member-B" } as const;
type Call = { sql: string; values: unknown[] };
type Reply = unknown | ((call: Call) => unknown);
function fixture(replies: Reply[], options: { deny?: boolean; denyAtCommit?: boolean; scope?: Partial<BusinessScope> } = {}) {
  const calls: Call[] = [], selections: Parameters<BusinessAccessPort["run"]>[2][] = [];
  let active = false, committed = 0;
  const raw = async (input: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
    assert.equal(active, true, "Every read must remain inside the original gate transaction");
    const call = Array.isArray(input) ? { sql: input.join("?"), values } : { sql: (input as Prisma.Sql).sql, values: (input as Prisma.Sql).values };
    calls.push(call);
    assert.ok(replies.length, "Unexpected SQL: " + call.sql);
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply(call) : reply;
  };
  const scope: BusinessScope = { tx: { $queryRaw: raw } as unknown as Prisma.TransactionClient, projectId: "project-A", enterpriseId: "enterprise-A",
    workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true, ...options.scope };
  const access: BusinessAccessPort = { async run(_request, action, selection, operation) {
    assert.equal(action, "view"); selections.push(selection);
    if (options.deny) throw new ForbiddenException();
    active = true;
    try { const result = await operation(scope); if (options.denyAtCommit) throw new ForbiddenException(); committed++; return result; }
    finally { active = false; }
  } };
  return { service: new BusinessOverviewService(access), calls, scope, access, selections, unused: () => replies.length, committed: () => committed };
}
function text(sql: Prisma.Sql) { return sql.sql.replace(/\s+/g, " "); }
function page(total: number, items: unknown[] = []) { return [{ total, items }]; }
function recognition(patch: Partial<RecognitionRow> = {}): RecognitionRow {
  return { id: "recognition-A", recordId: "assigned-B", kind: "trade", title: "合同", createdAt: "2026-11-28T00:00:00.000Z",
    sourceDraft: { documentType: "contract", text: "合同AB合同", fields: [] },
    suggestion: { documentType: "contract", summary: "Saved suggestion", fields: [{ id: "field-A", label: "字段", value: "值", quote: "合同", occurrence: 2, start: 4, end: 6 }] }, ...patch };
}

test("query strictly validates canonical UTC asOf, 24-hour tolerance, day and page selectors", () => {
  for (const days of ["7", "30", "90"]) {
    const w = overviewQuery({ ...query, days }, NOW);
    assert.equal(Date.parse(w.to) - Date.parse(w.from), Number(days) * 86_400_000);
    assert.equal(w.asOf, w.to); assert.equal(w.timeZone, "Asia/Shanghai");
  }
  assert.equal(overviewQuery({ enterpriseId: "enterprise-A" }, NOW).days, 30);
  const oldest = new Date(NOW.getTime() - 86_400_000).toISOString();
  assert.equal(overviewQuery({ ...query, asOf: oldest }, NOW).to, oldest);
  for (const asOf of ["2026-11-29T00:00:00Z", "2026-11-29T08:00:00.000+08:00", "2026-02-30T00:00:00.000Z", [], NOW,
    new Date(NOW.getTime() + 1).toISOString(), new Date(NOW.getTime() - 86_400_001).toISOString()]) {
    assert.throws(() => overviewQuery({ ...query, asOf }, NOW), BadRequestException);
  }
  for (const patch of [{ days: 7 }, { days: "07" }, { days: "8" }, { days: ["7"] }, { projectId: "foreign" }, { synthetic: false },
    { role: "admin" }, { enterpriseId: "a/b" }, { page: "1" }]) assert.throws(() => overviewQuery({ ...query, ...patch }, NOW), BadRequestException);
  for (const value of ["0", " 2", "1e2", 1, [], "1000001"]) assert.throws(() => overviewQuery({ ...query, page: value }, NOW, true), BadRequestException);
  assert.throws(() => overviewQuery({ ...query, pageSize: "101" }, NOW, true), BadRequestException);
  assert.equal(overviewQuery({ ...query, page: "2", pageSize: "100" }, NOW, true).page, 2);
  for (const id of ["unknown", "__proto__", "trade-documents/other", null]) assert.throws(() => metricId(id), BadRequestException);
});

test("each metric SQL uses a deduplicated real parent cohort, exact kind, synthetic and half-open time window", () => {
  const f = fixture([]), w = overviewQuery(query, NOW);
  for (const id of METRIC_IDS) {
    const sql = id === "recognized-documents" ? recognitionRows(f.scope, [own, assigned], w) : metricRows(f.scope, [own, assigned], id, w);
    const statement = text(sql);
    assert.match(statement, /r\.id IN \(\?,\?\)/);
    assert.match(statement, /r\.project_id = \? AND r\.enterprise_id = \?/);
    assert.match(statement, /r\.status = 'active' AND r\.synthetic = \?/);
    assert.match(statement, id === "marketing-tasks" || id === "marketing-results" || id === "campaign-drafts" ? /r\.kind = 'marketing-task'/ : /r\.kind = 'trade-document'/);
    assert.match(statement, /created_at >= \? AND .*created_at < \?/);
    const dates = sql.values.filter(v => v instanceof Date) as Date[];
    assert.deepEqual(dates.map(v => v.toISOString()), [w.from, w.to]);
    assert.ok(sql.values.includes("project-A")); assert.ok(sql.values.includes("enterprise-A")); assert.ok(sql.values.includes(true));
    assert.doesNotMatch(statement, /JOIN .*ai_itrade_record_assignment/);
    if (id !== "recognized-documents") assert.match(statement, /SELECT DISTINCT/);
  }
  const results = text(metricRows(f.scope, [own], "marketing-results", w));
  assert.match(results, /g\.id \|\| ':' \|\| v\.revision::text/);
  assert.match(results, /g\.ai_run_id = v\.ai_run_id AND g\.prompt_version = v\.prompt_version/);
  assert.match(results, /g\.workspace_id = \? AND g\.status = 'succeeded'/);
  assert.match(results, /v\.created_at >=/);
  const reports = text(metricRows(f.scope, [assigned], "review-reports", w));
  assert.doesNotMatch(reports, /format_version\s*=/, "Installed v1/v2/v3 formats must all count");
  const campaigns = text(metricRows(f.scope, [own], "campaign-drafts", w));
  assert.match(campaigns, /c\.synthetic = \? AND c\.status = 'draft'/);
});

test("cohort locks parents before assignments, uses EXISTS, and rejects revoke between selection and assignment lock", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const f = fixture([installed(), [own, assigned], [{ recordId: assigned.id }, { recordId: assigned.id }], page(1)]);
  const result = await f.service.details(req, "trade-documents", query);
  assert.equal(result.total, 1); assert.equal(f.committed(), 1);
  assert.match(f.calls[1].sql, /r\.owner_member_id = .* OR EXISTS/s);
  assert.match(f.calls[1].sql, /a\.project_id = r\.project_id AND a\.enterprise_id = r\.enterprise_id AND a\.member_id =/);
  assert.match(f.calls[1].sql, /ORDER BY r\.id FOR SHARE OF r/);
  assert.doesNotMatch(f.calls[1].sql, /JOIN/);
  assert.match(f.calls[2].sql, /ORDER BY a\.record_id FOR SHARE OF a/);
  assert.ok(f.calls[2].values.includes("member-A"));
  const revoked = fixture([installed(), [own, assigned], []]);
  await assert.rejects(revoked.service.details(req, "trade-documents", query), ForbiddenException);
  assert.equal(revoked.calls.length, 3); assert.equal(revoked.committed(), 0);
  const owner = fixture([installed(), [own], [], page(1)]);
  assert.equal((await owner.service.details(req, "marketing-tasks", query)).total, 1, "Self ownership needs no assignment");
});

test("enterprise role uses only authorized enterprise cohort; an inconsistent user scope never enables wide visibility", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const wide = fixture([installed(), [assigned], page(1)], { scope: { role: "operator", recordVisibility: "enterprise" } });
  await wide.service.details(req, "trade-documents", query);
  assert.equal(wide.calls.length, 3); assert.ok(wide.calls[1].values.includes(true));
  assert.ok(wide.calls[1].values.includes("enterprise-A"));
  const user = fixture([installed(), [assigned], []], { scope: { role: "user", recordVisibility: "enterprise" } });
  await assert.rejects(user.service.details(req, "trade-documents", query), ForbiddenException);
  assert.equal(user.calls[1].values.filter(value => value === false).length, 1);
  const narrowOperator = fixture([installed(), [assigned], []], { scope: { role: "operator", recordVisibility: "own-or-assigned" } });
  await assert.rejects(narrowOperator.service.details(req, "trade-documents", query), ForbiddenException);
});

test("strict original recognition validation removes invalid suggestions and JOIN duplicates before document dedup and paging", () => {
  const valid = recognition(), older = recognition({ id: "recognition-older", createdAt: "2026-11-27T00:00:00.000Z" });
  const malformed = recognition({ id: "recognition-newer", createdAt: "2026-11-28T01:00:00.000Z", suggestion: { ...valid.suggestion as object, summary: "" } });
  const candidates = [older, valid, valid, malformed, recognition({ id: "other", recordId: "other-document" })];
  const accepted = validRecognitions(candidates);
  assert.equal(accepted.length, 2); assert.ok(accepted.some(row => row.id === valid.id)); assert.ok(!accepted.some(row => row.id === malformed.id));
  const field = { id: "field-A", label: "字段", value: "值", quote: "合同", occurrence: 2, start: 4, end: 6 };
  for (const suggestion of [null, {}, { ...valid.suggestion as object, documentType: "invoice" },
    { ...valid.suggestion as object, fields: [] }, { ...valid.suggestion as object, fields: [field, field] },
    { ...valid.suggestion as object, extra: true },
    ...[{ quote: "虚构" }, { occurrence: 1 }, { start: 3 }, { end: 5 }, { label: "" }, { occurrence: 0 }, { extra: "ignored?" }]
      .map(patch => ({ ...valid.suggestion as object, fields: [{ ...field, ...patch }] }))]) {
    assert.equal(validRecognitions([recognition({ suggestion })]).length, 0);
  }
  const f = fixture([]), statement = text(recognitionRows(f.scope, [assigned], overviewQuery(query, NOW)));
  assert.match(statement, /ar\.status = 'succeeded'/);
  assert.match(statement, /ar\.workspace_id = g\.workspace_id AND ar\.member_id = g\.requester_member_id/);
  assert.match(statement, /ar\.agent_code = 'itrade-trade-recognition-v1'/);
  assert.match(statement, /sv\.revision = g\.source_revision/);
  assert.match(statement, /g\.parse_error_code IS NULL AND g\.suggestion IS NOT NULL/);
  assert.doesNotMatch(statement, /LIMIT|DISTINCT ON/, "Do not lose earlier valid suggestions before validation");
});

test("overview and every detail reuse the same SQL scope/window and count/page CTE", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const totals = [2, 3, 4, 1, 5, 6];
  const overview = fixture([installed(), [own, assigned], [{ recordId: assigned.id }], page(2), page(3), page(4), [recognition(), recognition()], page(5), page(6)]);
  const result = await overview.service.overview(req, query);
  assert.deepEqual(result.metrics.map(metric => metric.value), totals);
  assert.deepEqual(result.metrics.map(metric => metric.id), METRIC_IDS);
  assert.equal(result.asOf, NOW.toISOString()); assert.equal(result.synthetic, true); assert.equal(result.recordVisibility, "own-or-assigned");
  assert.deepEqual(overview.selections, [{ enterpriseId: "enterprise-A", kind: "trade-document", event: "trade-document.overview-read" }]);
  for (const [index, id] of METRIC_IDS.entries()) {
    const stored = { id: id === "campaign-drafts" ? "campaign-A" : "item-A", recordId: assigned.id,
      kind: id === "campaign-drafts" ? "campaign" : id.startsWith("marketing") ? "marketing" : "trade", title: "Saved title", createdAt: NOW };
    const detail = fixture([installed(), [own, assigned], [{ recordId: assigned.id }], id === "recognized-documents" ? [recognition(), recognition()] : page(totals[index], [stored])]);
    const response = await detail.service.details(req, id, { ...query, asOf: result.asOf });
    assert.equal(response.total, result.metrics[index].value); assert.equal(response.from, result.from); assert.equal(response.to, result.to);
    assert.equal(response.items.length, 1); assert.equal(detail.unused(), 0);
    assert.match(response.items[0].href, /^\/ai-itrade\/(marketing|trade-documents|campaigns)\?/);
    assert.deepEqual(Object.keys(response.items[0]).sort(), ["id", "recordId", "kind", "title", "createdAt", "href"].sort());
    assert.deepEqual(detail.selections, [{ enterpriseId: "enterprise-A", kind: "trade-document", event: "trade-document.overview-details" }]);
    const countCall = overview.calls[3 + index], pageCall = detail.calls[3];
    assert.equal(countCall.sql, pageCall.sql);
    assert.deepEqual(countCall.values.slice(0, -2), pageCall.values.slice(0, -2));
    if (id !== "recognized-documents") {
      assert.match(pageCall.sql, /WITH visible AS/); assert.match(pageCall.sql, /count\(\*\)::int FROM visible/);
      assert.match(pageCall.sql, /SELECT \* FROM visible ORDER BY "createdAt" DESC, id DESC/);
      assert.deepEqual(countCall.values.slice(-2), [0, 0]); assert.deepEqual(pageCall.values.slice(-2), [20, 0]);
    }
  }
});

test("recognition details paginate after validation, retain total beyond last page and do not expose source text", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const f = fixture([installed(), [assigned], [{ recordId: assigned.id }], [recognition(), recognition(), recognition({ suggestion: null })]]);
  const response = await f.service.details(req, "recognized-documents", { ...query, page: "2", pageSize: "1" });
  assert.equal(response.total, 1); assert.deepEqual(response.items, []); assert.equal(response.page, 2);
  assert.equal(JSON.stringify(response).includes("suggestion"), false); assert.equal(JSON.stringify(response).includes("合同AB合同"), false);
});

test("missing installation is unavailable/null; an installed empty cohort is a real zero", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const missing = installed().map(row => ({ ...row, installed: false }));
  const absent = fixture([missing]), overview = await absent.service.overview(req, query);
  assert.equal(absent.calls.length, 1);
  assert.ok(overview.metrics.every(metric => metric.value === null && metric.status === "unavailable" && metric.reason === "DATA_SOURCE_NOT_INSTALLED"));
  const absentDetails = fixture([missing]);
  await assert.rejects(absentDetails.service.details(req, "review-reports", query), ServiceUnavailableException);
  assert.equal(absentDetails.calls.length, 1);
  const empty = fixture([installed(), []]);
  assert.ok((await empty.service.overview(req, query)).metrics.every(metric => metric.value === 0 && metric.status === "ready"));
  assert.equal(empty.calls.length, 2);
  const partial = fixture([installed().map(row => ({ ...row, installed: row.name !== "ai_agent_run" })), []]);
  const partialOverview = await partial.service.overview(req, query);
  assert.deepEqual(partialOverview.metrics.filter(metric => metric.status === "unavailable").map(metric => metric.id), ["recognized-documents"]);
  assert.ok(partialOverview.metrics.filter(metric => metric.id !== "recognized-documents").every(metric => metric.value === 0 && metric.status === "ready"));
  assert.equal(DEFINITIONS["recognized-documents"].dedupKey, "recordId");
});

test("gate denial, commit reauthorization failure, invalid parameters and storage failures never return results", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  for (const method of ["overview", "details"] as const) {
    const denied = fixture([], { deny: true });
    await assert.rejects(method === "overview" ? denied.service.overview(req, query) : denied.service.details(req, "trade-documents", query), ForbiddenException);
    assert.equal(denied.calls.length, 0);
  }
  const revoked = fixture([installed(), []], { denyAtCommit: true });
  await assert.rejects(revoked.service.overview(req, query), ForbiddenException); assert.equal(revoked.committed(), 0);
  const invalid = fixture([]);
  await assert.rejects(invalid.service.details(req, "__proto__", query), BadRequestException); assert.equal(invalid.calls.length, 0);
  const malformedStorage = fixture([[]]);
  await assert.rejects(malformedStorage.service.overview(req, query), ServiceUnavailableException);
  const noPage = fixture([installed(), [own], [], []]);
  await assert.rejects(noPage.service.details(req, "marketing-tasks", query), ServiceUnavailableException);
});

test("cohort has no nested transaction, write, private configuration or model port dependency", async () => {
  const f = fixture([[own], []]);
  const value = await f.access.run(req, "view", { enterpriseId: "enterprise-A", kind: "trade-document", event: "trade-document.overview-read" }, lockCohort);
  assert.deepEqual(value, [own]); assert.equal(f.unused(), 0);
  assert.ok(f.calls.every(call => !/INSERT|UPDATE|DELETE/.test(call.sql)));
});
