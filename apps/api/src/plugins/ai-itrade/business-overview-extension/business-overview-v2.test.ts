import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import { BusinessOverviewService } from "../business-overview/business-overview.service";
import { overviewQuery } from "../business-overview/input";
import { DEFINITIONS, TABLES } from "../business-overview/metrics";
import { METRIC_IDS } from "../business-overview/types";
import type { RecognitionRow } from "../business-overview/recognitions";
import { QUESTION_DEFINITIONS } from "../question-runtime/types";
import { DEFINITIONS_V2, EXTENSION_DEFINITIONS, TABLES_V2, extensionRows, metricIdV2 } from "./metrics";
import { EXTENSION_METRIC_IDS, METRIC_IDS_V2 } from "./types";
import { decisionSnapshot } from "../business-questions/question-validation";

const NOW = new Date("2026-11-29T00:00:00.000Z");
const query = { enterpriseId: "enterprise-A", days: "7", asOf: NOW.toISOString() };
const req = { headers: {} } as ClientRequest;
const installed = () => TABLES_V2.map(name => ({ name, installed: true }));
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

test("v2 extends the original owner without changing six IDs, definitions or any five-question metric lists", () => {
  assert.equal(METRIC_IDS.length, 6); assert.equal(METRIC_IDS_V2.length, 8);
  assert.deepEqual(METRIC_IDS_V2.slice(0, 6), METRIC_IDS);
  for (const id of METRIC_IDS) assert.equal(DEFINITIONS_V2[id], DEFINITIONS[id]);
  assert.equal(QUESTION_DEFINITIONS.length, 5);
  assert.ok(QUESTION_DEFINITIONS.every(q => q.metrics.every(id => METRIC_IDS.includes(id))));
  assert.equal(EXTENSION_DEFINITIONS["publication-records"].dedupKey, "publicationId");
  assert.match(EXTENSION_DEFINITIONS["publication-records"].label, /含已撤回/);
  assert.match(EXTENSION_DEFINITIONS["lead-records"].definition, /不代表唯一客户数或成交数/);
  for (const id of ["unknown", "__proto__", "lead-records/other", null, []]) assert.throws(() => metricIdV2(id), BadRequestException);
});

test("both new row relations bind the exact project, enterprise, workspace, marketing parent and half-open time interval", () => {
  const f = fixture([]);
  for (const days of ["7", "30", "90"]) for (const id of EXTENSION_METRIC_IDS) {
    const w = overviewQuery({ ...query, days }, NOW), sql = extensionRows(f.scope, [own, assigned], id, w), statement = text(sql);
    assert.match(statement, /SELECT DISTINCT/); assert.match(statement, /r\.id IN \(\?,\?\)/);
    assert.match(statement, /r\.project_id = \? AND r\.enterprise_id = \?/);
    assert.match(statement, /r\.kind = 'marketing-task' AND r\.status = 'active' AND r\.synthetic = \?/);
    assert.ok(sql.values.includes("workspace-A")); assert.ok(sql.values.includes("project-A")); assert.ok(sql.values.includes("enterprise-A"));
    assert.deepEqual(sql.values.filter(v => v instanceof Date).map(v => (v as Date).toISOString()), [w.from, w.to]);
    assert.doesNotMatch(statement, /JOIN .*ai_itrade_record_assignment|public_slug|contact_name|email|company|phone|message|note|SELECT [a-z]\.\*/);
    assert.doesNotMatch(statement, /decision|reviewer|published_by_member_id|c\.revision\s*=/, "Historical records do not claim current link eligibility");
    if (id === "publication-records") {
      assert.match(statement, /r\.id = p\.source_record_id AND r\.project_id = p\.project_id AND r\.enterprise_id = p\.enterprise_id/);
      assert.match(statement, /c\.id = p\.campaign_id AND c\.project_id = p\.project_id AND c\.enterprise_id = p\.enterprise_id AND c\.source_record_id = p\.source_record_id/);
      assert.match(statement, /p\.workspace_id = \? AND p\.synthetic = r\.synthetic AND c\.synthetic = r\.synthetic/);
      assert.match(statement, /p\.status IN \(.published., .withdrawn.\)/);

      assert.match(statement, /p\.published_at AS "createdAt"/);
      assert.match(statement, /p\.published_at >= \? AND p\.published_at < \?/);
      assert.doesNotMatch(statement, /withdrawn_at|created_at/);
    } else {
      assert.match(statement, /FROM public\.ai_itrade_lead l JOIN public\.ai_itrade_scoped_record r ON r\.id = l\.source_record_id AND r\.project_id = l\.project_id AND r\.enterprise_id = l\.enterprise_id/);
      assert.match(statement, /c\.id = l\.campaign_id AND c\.project_id = l\.project_id AND c\.enterprise_id = l\.enterprise_id AND c\.source_record_id = l\.source_record_id AND c\.synthetic = l\.synthetic/);
      assert.match(statement, /LEFT JOIN public\.ai_itrade_campaign_publication p ON p\.id = l\.publication_id AND p\.project_id = l\.project_id AND p\.enterprise_id = l\.enterprise_id/);
      assert.match(statement, /p\.workspace_id = l\.workspace_id AND p\.campaign_id = l\.campaign_id AND p\.source_record_id = l\.source_record_id AND p\.synthetic = l\.synthetic/);
      assert.match(statement, /l\.workspace_id = \? AND l\.synthetic = r\.synthetic/);
      assert.match(statement, /l\.source = .manual. AND l\.publication_id IS NULL/);
      assert.match(statement, /l\.source = .landing-form. AND p\.id IS NOT NULL AND p\.status IN/);
      assert.match(statement, /l\.created_at >= \? AND l\.created_at < \?/);
      assert.doesNotMatch(statement, /l\.status\s*=|normalized_email|DISTINCT.*email/);
    }
  }
});

test("all eight overview totals and details use identical scoped rows and asOf for every supported window", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const totals = [2, 3, 4, 1, 5, 6, 7, 8];
  for (const days of ["7", "30", "90"]) {
    const q = { ...query, days }, overview = fixture([installed(), [own, assigned], [{ recordId: assigned.id }],
      page(2), page(3), page(4), [recognition()], page(5), page(6), page(7), page(8)]);
    const result = await overview.service.overviewV2(req, q);
    assert.equal(result.schemaVersion, 2); assert.deepEqual(result.metrics.map(m => m.id), METRIC_IDS_V2);
    assert.deepEqual(result.metrics.map(m => m.value), totals);
    for (const [i, id] of METRIC_IDS_V2.entries()) {
      const detail = fixture([installed(), [own, assigned], [{ recordId: assigned.id }], id === "recognized-documents" ? [recognition()] : page(totals[i])]);
      const d = await detail.service.detailsV2(req, id, { ...q, asOf: result.asOf });
      assert.equal(d.schemaVersion, 2); assert.equal(d.total, result.metrics[i].value);
      assert.equal(d.asOf, result.asOf); assert.equal(d.from, result.from); assert.equal(d.to, result.to);
      const count = overview.calls[i + 3], details = detail.calls[3];
      assert.equal(count.sql, details.sql);
      assert.deepEqual(count.values.slice(0, -2), details.values.slice(0, -2));
      if (id !== "recognized-documents") {
        assert.match(details.sql, /WITH visible AS/); assert.match(details.sql, /count\(\*\)::int FROM visible/);
        assert.deepEqual(count.values.slice(-2), [0, 0]); assert.deepEqual(details.values.slice(-2), [20, 0]);
      }
    }
  }
});

test("trusted decision snapshot reads all eight exact V2 relations, full contributing parents and bounded source examples", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const totals = [2, 3, 4, 1, 5, 6, 7, 8];
  for (const days of [7, 30, 90] as const) {
    const rows = METRIC_IDS_V2.map((id, index) => Array.from({ length: totals[index] }, (_, i) => ({
      id: `${id}-${i}`, recordId: `source-${index}-${i}`, kind: id === "publication-records" ? "publication" : id === "lead-records" ? "lead"
        : id === "campaign-drafts" ? "campaign" : id.startsWith("marketing-") ? "marketing" : "trade",
      title: "授权来源任务", createdAt: "2026-11-28T00:00:00.000Z", campaignId: "campaign-A",
      publicationId: id === "publication-records" ? `${id}-${i}` : null, status: id === "lead-records" ? "new" : "withdrawn",
    })));
    const expected = [...new Set(rows.flatMap((values, i) => i === 3 ? [assigned.id] : values.map(r => r.recordId)))].sort();
    const f = fixture([installed(), [own, assigned], [{ recordId: assigned.id }],
      ...rows.map((values, i) => i === 3 ? [recognition()] : page(totals[i], values))]);
    const s = await f.access.run(req, "view", { enterpriseId: query.enterpriseId, kind: "trade-document", event: "trade-document.overview-read" },
      scope => f.service.decisionSnapshotInScope(scope, days));
    assert.equal(s.asOf, query.asOf); assert.equal(s.days, days); assert.equal(s.to, s.asOf);
    assert.deepEqual(s.metrics.map(m => m.value), totals); assert.deepEqual(s.metrics.map(m => m.id), METRIC_IDS_V2);
    assert.deepEqual(s.sourceRecordIds, expected); assert.equal(s.sources.length, 8);
    const last = s.sources.at(-1)!;
    assert.equal(last.kind, "lead"); assert.equal("publicationId" in last && last.publicationId, null);
    assert.deepEqual(decisionSnapshot(s, `d${days}`, query.enterpriseId), s);
    assert.deepEqual(f.calls[0].values, TABLES_V2); assert.equal(f.unused(), 0);
    for (const c of f.calls.slice(3)) if (c.sql.includes("WITH visible AS")) assert.deepEqual(c.values.slice(-2), [501, 0]);
  }
});

test("decision source admission refuses missing modules and incomplete/oversized facts rather than fabricating empty", async () => {
  const run = (f: ReturnType<typeof fixture>) => f.access.run(req, "view", { enterpriseId: query.enterpriseId, kind: "trade-document", event: "trade-document.overview-read" },
    scope => f.service.decisionSnapshotInScope(scope, 30));
  const missing = fixture([installed().map(row => ({ ...row, installed: row.name !== "ai_itrade_lead" }))]);
  await assert.rejects(run(missing), ServiceUnavailableException); assert.equal(missing.calls.length, 1);
  const partial = fixture([installed(), [own], [], page(1, [])]); await assert.rejects(run(partial), ServiceUnavailableException);
  const tooMany = fixture([installed(), [own], [], page(501, [])]); await assert.rejects(run(tooMany), ServiceUnavailableException);
  const empty = fixture([installed(), []], { scope: { synthetic: false } });
  const saved = await run(empty); assert.equal(saved.synthetic, false); assert.ok(saved.metrics.every(m => m.status === "ready" && m.value === 0));
  assert.deepEqual(saved.sourceRecordIds, []); assert.deepEqual(saved.sources, []);
});

test("manual leads retain null publication IDs for every follow-up state and use original scoped parent with no contact projection", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const statuses = ["new", "contacted", "qualified", "closed"];
  const rows = statuses.map((status, i) => ({ id: `manual-${i}`, recordId: own.id, kind: "lead", title: "营销任务", createdAt: NOW,
    campaignId: "campaign-A", publicationId: null, status, email: "PRIVATE", contactName: "PRIVATE", note: "PRIVATE" }));
  const f = fixture([installed(), [own], [], page(4, rows)]), result = await f.service.detailsV2(req, "lead-records", query);
  assert.equal(result.total, 4); assert.ok(result.items.every(row => "publicationId" in row && row.publicationId === null));
  assert.deepEqual(result.items.map(row => "status" in row && row.status), statuses); assert.doesNotMatch(JSON.stringify(result), /PRIVATE|contactName|email|note/);
  const sql = f.calls.at(-1)!;
  assert.match(sql.sql, /l\.source = 'manual' AND l\.publication_id IS NULL/);
  assert.match(sql.sql, /l\.source = 'landing-form' AND p\.id IS NOT NULL/);
  assert.match(sql.sql, /r\.synthetic =/); assert.match(sql.sql, /l\.synthetic = r\.synthetic/); assert.match(sql.sql, /l\.workspace_id =/);
  assert.ok(sql.values.includes(true)); assert.doesNotMatch(sql.sql, /l\.status\s*=/);
});

test("publication and every lead follow-up status paginate by original IDs and project no contacts", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  for (const id of EXTENSION_METRIC_IDS) {
    const statuses = id === "publication-records" ? ["published", "withdrawn"] : ["new", "contacted", "qualified", "closed"];
    const rows = statuses.map((status, i) => ({ id: `${id}-${i}`, recordId: own.id, kind: id === "publication-records" ? "publication" : "lead",
      title: "发布标题", createdAt: new Date(NOW.getTime() - 1000), campaignId: "campaign-A", publicationId: id === "publication-records" ? `${id}-${i}` : "publication-A", status,
      contactName: "NEVER-RETURN", email: "secret@example.invalid", phone: "12345678", note: "private follow-up" }));
    const ids: string[] = [];
    for (let p = 1; p <= rows.length + 1; p++) {
      const f = fixture([installed(), [own], [], (call: Call) => {
        assert.deepEqual(call.values.slice(-2), [1, p - 1]); return page(rows.length, rows.slice(p - 1, p));
      }]);
      const result = await f.service.detailsV2(req, id, { ...query, page: String(p), pageSize: "1" });
      assert.equal(result.total, rows.length); ids.push(...result.items.map(row => row.id));
      if (p <= rows.length) {
        const row = result.items[0]; assert.equal("status" in row && row.status, statuses[p - 1]);
        assert.equal(row.href, `/ai-itrade/campaigns?${id === "publication-records" ? "publicationId" : "leadId"}=${rows[p - 1].id}&recordId=${own.id}`);
        assert.deepEqual(Object.keys(row).sort(), ["id", "recordId", "kind", "title", "createdAt", "campaignId", "publicationId", "status", "href"].sort());
      } else assert.deepEqual(result.items, []);
      assert.doesNotMatch(JSON.stringify(result), /NEVER-RETURN|secret@example|private follow-up|contactName|phone/);
    }
    assert.deepEqual(ids, rows.map(row => row.id));
  }
});

test("all eight page traversals retain server total, stable order and a complete deduplicated ID set", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  for (const id of METRIC_IDS_V2) {
    const kind = id === "publication-records" ? "publication" : id === "lead-records" ? "lead"
      : id === "campaign-drafts" ? "campaign" : id.startsWith("marketing-") ? "marketing" : "trade";
    const rows = Array.from({ length: 23 }, (_, i) => ({ id: `${id}-${String(23 - i).padStart(2, "0")}`, recordId: `parent-${i}`,
      kind, title: "Saved title", createdAt: "2026-11-28T00:00:00.000Z", campaignId: "campaign-A", publicationId: "publication-A", status: kind === "lead" ? "new" : "withdrawn" }));
    const all: string[] = [];
    for (let p = 1; p <= 4; p++) {
      const f = fixture([installed(), [own], [], id === "recognized-documents" ? rows.map(row => recognition({ ...row, kind: "trade" }))
        : (call: Call) => { assert.deepEqual(call.values.slice(-2), [10, (p - 1) * 10]); return page(23, rows.slice((p - 1) * 10, p * 10)); }]);
      const result = await f.service.detailsV2(req, id, { ...query, page: String(p), pageSize: "10" });
      assert.equal(result.total, 23); assert.equal(result.page, p); assert.equal(result.asOf, query.asOf);
      assert.equal(result.items.length, p === 1 || p === 2 ? 10 : p === 3 ? 3 : 0);
      all.push(...result.items.map(row => row.id));
    }
    assert.deepEqual(all, rows.map(row => row.id)); assert.equal(new Set(all).size, 23);
  }
});

test("missing new source is null/unavailable, installed empty scope is ready zero, and read failure never fabricates zero", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const absent = installed().map(row => ({ ...row, installed: row.name !== "ai_itrade_lead" }));
  const partial = fixture([absent, []]), response = await partial.service.overviewV2(req, query);
  assert.deepEqual(response.metrics.filter(m => m.status === "unavailable").map(m => [m.id, m.value]), [["lead-records", null]]);
  assert.ok(response.metrics.filter(m => m.id !== "lead-records").every(m => m.value === 0 && m.status === "ready"));
  const missing = fixture([absent]); await assert.rejects(missing.service.detailsV2(req, "lead-records", query), ServiceUnavailableException);
  const none = fixture([installed().map(row => ({ ...row, installed: false }))]);
  assert.ok((await none.service.overviewV2(req, query)).metrics.every(m => m.value === null)); assert.equal(none.calls.length, 1);
  const empty = fixture([installed(), []]); assert.ok((await empty.service.overviewV2(req, query)).metrics.every(m => m.value === 0));
  const failure = fixture([installed(), [own], [], new Error("storage failure")]);
  await assert.rejects(failure.service.detailsV2(req, "publication-records", query), /storage failure/);
  assert.equal(failure.committed(), 0);
});

test("pinned asOf re-enters the original member gate and parent→assignment locks; revoked members or assignments yield no result", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  for (const id of EXTENSION_METRIC_IDS) {
    const denied = fixture([], { deny: true }); await assert.rejects(denied.service.detailsV2(req, id, query), ForbiddenException);
    assert.equal(denied.calls.length, 0);
    const revoked = fixture([installed(), [assigned], []]);
    await assert.rejects(revoked.service.detailsV2(req, id, query), ForbiddenException); assert.equal(revoked.committed(), 0);
    assert.match(revoked.calls[1].sql, /ORDER BY r\.id FOR SHARE OF r/); assert.match(revoked.calls[2].sql, /ORDER BY a\.record_id FOR SHARE OF a/);
    const commitDenied = fixture([installed(), [own], [], page(0)], { denyAtCommit: true });
    await assert.rejects(commitDenied.service.detailsV2(req, id, query), ForbiddenException); assert.equal(commitDenied.committed(), 0);
  }
  const denyOverview = fixture([], { deny: true }); await assert.rejects(denyOverview.service.overviewV2(req, query), ForbiddenException);
});

test("v1 still probes only original sources and serializes six metrics, while all five question snapshots remain v1", async t => {
  t.mock.method(Date, "now", () => NOW.getTime());
  const originalInstalled = TABLES.map(name => ({ name, installed: true }));
  const legacy = fixture([originalInstalled, []]), old = await legacy.service.overview(req, query);
  assert.deepEqual(old.metrics.map(m => m.id), METRIC_IDS); assert.equal("schemaVersion" in old, false);
  assert.deepEqual(legacy.calls[0].values, TABLES);
  for (const q of QUESTION_DEFINITIONS) {
    const f = fixture([originalInstalled, []]);
    const snapshot = await f.access.run(req, "view", { enterpriseId: "enterprise-A", kind: "trade-document", event: "trade-document.overview-read" },
      s => f.service.questionSnapshotInScope(s, q.days, q.metrics));
    assert.deepEqual(snapshot.metrics.map(m => m.id), q.metrics); assert.equal("schemaVersion" in snapshot, false);
    assert.deepEqual(snapshot.sourceRecordIds, []); assert.deepEqual(snapshot.sources, []);
  }
  for (const id of EXTENSION_METRIC_IDS) await assert.rejects(fixture([]).service.details(req, id, query), BadRequestException);
  for (const method of ["overviewV2", "detailsV2"] as const) {
    const f = fixture([]);
    await assert.rejects(method === "overviewV2" ? f.service.overviewV2(req, { ...query, v: "2" })
      : f.service.detailsV2(req, "lead-records", { ...query, v: "2" }), BadRequestException);
  }
});
