import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { BadRequestException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import { businessSearchEntryAudit } from "./entry-audit";
import { BusinessSearchService } from "./business-search.service";
import { generateBusinessSearchContractSamples } from "./generate-contract-samples";
import { literalTitlePattern, normalizeSearchText, parseBusinessSearchQuery } from "./input";
import { queryBusinessSearchTitles } from "./query";
import { serializeBusinessSearchPage } from "./serializer";
import type { BusinessSearchRawPage, BusinessSearchRow } from "./types";

const input = { enterpriseId: "enterprise-A", kind: "marketing-task", q: "报价" };
const row: BusinessSearchRow = { id: "task-A", enterpriseId: "enterprise-A", kind: "marketing-task", title: "报价",
  revision: 1, updatedAt: new Date("2026-12-01T00:00:00.000Z"), synthetic: true };
function scopeFor(execute: (query: Prisma.Sql) => Promise<BusinessSearchRawPage[]>): BusinessScope {
  return { tx: { $queryRaw: execute }, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A",
    memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true } as unknown as BusinessScope;
}
// SQL double only: root must inject the extracted ORIGINAL owner predicate and exercise a real DB.
const originalPredicateShape = (scope: BusinessScope) => Prisma.sql`r.project_id = ${scope.projectId}
  AND r.enterprise_id = ${scope.enterpriseId} AND r.status = 'active'
  AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean
    OR r.owner_member_id = ${scope.memberId} OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a
      WHERE a.project_id = r.project_id AND a.enterprise_id = r.enterprise_id AND a.record_id = r.id AND a.member_id = ${scope.memberId}))`;

test("strict scalar query normalizes Unicode, bounds pages and never permits an empty broad query", () => {
  assert.deepEqual(parseBusinessSearchQuery({ ...input, q: "  ＡＢＣ e\u0301  " }), { enterpriseId: "enterprise-A", kind: "marketing-task", q: "ABC é", page: 1, pageSize: 20 });
  assert.equal(normalizeSearchText("😀".repeat(80)), "😀".repeat(80));
  assert.equal(parseBusinessSearchQuery({ ...input, page: "10000", pageSize: "50" }).pageSize, 50);
  for (const patch of [{ q: "" }, { q: " \u3000 " }, { q: ["报价"] }, { q: "a".repeat(81) }, { q: "😀".repeat(81) }, { q: "\0" }, { q: "\ud800" },
    { kind: "all" }, { kind: ["marketing-task", "trade-document"] }, { enterpriseId: "foreign enterprise" }, { enterpriseId: ["enterprise-A"] },
    { page: "0" }, { page: "10001" }, { page: "1.2" }, { page: "1e2" }, { page: "01" }, { page: 1 }, { page: ["1"] },
    { pageSize: "0" }, { pageSize: "51" }, { ownerMemberId: "forged" }, { body: "secret" }, { q: undefined }]) {
    assert.throws(() => parseBusinessSearchQuery({ ...input, ...patch }), BadRequestException);
  }
  for (const invalid of [null, [], "query", 1]) assert.throws(() => parseBusinessSearchQuery(invalid), BadRequestException);
});

test("literal %, underscore, backslash, quotes and Unicode are bound values only", async () => {
  assert.equal(literalTitlePattern("%_\\'"), "%\\%\\_\\\\'%");
  const q = "%_\\' OR 1=1 -- 中😀";
  let calls = 0;
  const scope = scopeFor(async sql => {
    calls++;
    assert.match(sql.text, /r\.title ILIKE \$\d+ ESCAPE E'\\\\'/);
    assert.equal(sql.values.includes(literalTitlePattern(q)), true);
    assert.equal(sql.text.includes(q), false);
    assert.equal(sql.text.includes("OR 1=1"), false);
    assert.doesNotMatch(sql.text, /draft|file_asset|contact|content|source_ref/i);
    return [{ items: [], total: 0 }];
  });
  await queryBusinessSearchTitles(scope, parseBusinessSearchQuery({ ...input, q }), originalPredicateShape(scope));
  assert.equal(calls, 1);
});

test("one selected detail owner, original own/assigned predicate and same CTE count/page share exact scoped tx", async () => {
  for (const kind of ["marketing-task", "trade-document"] as const) {
    let calls = 0;
    const scope = scopeFor(async sql => {
      calls++;
      assert.match(sql.text, new RegExp(`JOIN ai_itrade_${kind === "marketing-task" ? "marketing_task" : "trade_document"} d ON d.record_id = r.id`));
      assert.doesNotMatch(sql.text, new RegExp(`JOIN ai_itrade_${kind === "marketing-task" ? "trade_document" : "marketing_task"}`));
      for (const fragment of ["r.owner_member_id =", "a.project_id = r.project_id", "a.enterprise_id = r.enterprise_id", "a.record_id = r.id", "a.member_id =",
        "r.project_id =", "r.enterprise_id =", "r.kind =", "r.status = 'active'", "r.synthetic =", 'ORDER BY "updatedAt" DESC, id DESC']) assert.ok(sql.text.includes(fragment), fragment);
      assert.equal(sql.values.includes(false), true, "user retains own-or-assigned rather than enterprise-wide scope");
      assert.equal(sql.values.filter(v => v === scope.memberId).length, 2);
      assert.equal(sql.values.includes(scope.projectId), true); assert.equal(sql.values.includes(scope.enterpriseId), true);
      assert.equal(sql.values.includes(scope.synthetic), true); assert.equal(sql.values.includes(kind), true);
      assert.equal((sql.text.match(/WITH visible AS/g) ?? []).length, 1);
      assert.equal((sql.text.match(/FROM visible/g) ?? []).length, 2);
      assert.deepEqual(sql.values.slice(-2), [2, 2]);
      return [{ items: [{ ...row, kind }], total: 3 }];
    });
    const result = await queryBusinessSearchTitles(scope, parseBusinessSearchQuery({ ...input, kind, page: "2", pageSize: "2" }), originalPredicateShape(scope));
    assert.equal(result.items[0].kind, kind); assert.equal(result.page, 2); assert.equal(result.total, 3); assert.equal(calls, 1);
  }
});

test("original run owns selected kind/list event, tx, validation and failure: never unaudited fallback", async () => {
  let completed = false, queried = 0, originalScope: BusinessScope | null = null;
  const scope = scopeFor(async () => { queried++; return [{ items: [row], total: 1 }]; });
  const request = {} as ClientRequest;
  const access: BusinessAccessPort = { async run(req, action, selection, operation) {
    assert.equal(req, request); assert.equal(action, "view");
    assert.deepEqual(selection, { enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.list" });
    const result = await operation(scope); completed = true; return result;
  } };
  const service = new BusinessSearchService(access, { visibility(received, kind) { originalScope = received; assert.equal(kind, "marketing-task"); return originalPredicateShape(received); } });
  assert.equal((await service.search(request, input)).total, 1); assert.equal(completed, true); assert.equal(originalScope, scope);
  await assert.rejects(service.search(request, { ...input, unknown: true }), BadRequestException); assert.equal(queried, 1);
  const denied = new BusinessSearchService({ async run() { throw new ForbiddenException(); } }, { visibility() { throw new Error("must not run"); } });
  await assert.rejects(denied.search(request, input), ForbiddenException);
  const failedAudit: BusinessAccessPort = { async run(_r, _a, _s, operation) { await operation(scope); throw new ServiceUnavailableException("Audit failed"); } };
  await assert.rejects(new BusinessSearchService(failedAudit, { visibility: originalPredicateShape }).search(request, input), ServiceUnavailableException);
  const brokenOwner = new BusinessSearchService(access, { visibility() { throw new ServiceUnavailableException(); } });
  await assert.rejects(brokenOwner.search(request, input), ServiceUnavailableException);
});

test("serializer whitelists title projection and refuses foreign scope, wrong kind, synthetic, cardinality and invalid dates", () => {
  const query = parseBusinessSearchQuery(input);
  const extra = { ...row, draft: { secret: "private body" }, file: "secret", ownerMemberId: "private" };
  const result = serializeBusinessSearchPage({ items: [extra], total: 1 }, query, true);
  assert.deepEqual(Object.keys(result.items[0]), ["id", "enterpriseId", "kind", "title", "revision", "updatedAt", "synthetic"]);
  for (const patch of [{ enterpriseId: "foreign" }, { kind: "trade-document" as const }, { synthetic: false }, { revision: 0 }, { updatedAt: "invalid" }, { title: "" }]) {
    assert.throws(() => serializeBusinessSearchPage({ items: [{ ...row, ...patch }], total: 1 }, query, true), ServiceUnavailableException);
  }
  assert.throws(() => serializeBusinessSearchPage({ items: [row], total: 2 }, query, true), ServiceUnavailableException);
  assert.throws(() => serializeBusinessSearchPage({ items: [], total: 1 }, query, true), ServiceUnavailableException);
  assert.equal(serializeBusinessSearchPage({ items: [], total: 1 }, { ...query, page: 10000 }, true).total, 1);
});

test("producer fixture comes from production serializer/interceptor/filter and is checked for drift", async () => {
  const actual = await generateBusinessSearchContractSamples();
  assert.deepEqual(JSON.parse(readFileSync(join(__dirname, "contract-samples.json"), "utf8")), actual);
  assert.deepEqual(actual.envelopes.list, { success: true, data: actual.list, message: "ok" });
  assert.equal(actual.list.items[0].updatedAt, "2026-12-01T01:00:00.000Z");
  assert.deepEqual(Object.values(actual.errors).map(e => e.status), [400, 401, 403, 503]);
  assert.equal(businessSearchEntryAudit({ kind: "trade-document" }).event, "trade-document.list");
  assert.equal(businessSearchEntryAudit({ kind: "marketing-task" }).event, "marketing-task.list");
});
