import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import type { BusinessOverviewService } from "../business-overview/business-overview.service";
import { ITradeQuestionSnapshotService } from "./overview-snapshot.service";
import { QUESTION_DEFINITIONS, type QuestionSnapshot } from "./types";

function fixture() {
  let visible = [{ id: "own", kind: "marketing-task", ownerMemberId: "member" }, { id: "assigned", kind: "trade-document", ownerMemberId: "other" }];
  let assignments = [{ recordId: "assigned" }]; const queries: string[] = [], reads: unknown[][] = [];
  const tx = { $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray) => {
    const text = "sql" in sql ? sql.sql : sql.join("?"); queries.push(text);
    return text.includes("FROM public.ai_itrade_scoped_record r") ? visible : assignments;
  } } as unknown as Prisma.TransactionClient;
  const scope: BusinessScope = { tx, projectId: "project", enterpriseId: "A", workspaceId: "workspace", memberId: "member", role: "user", recordVisibility: "own-or-assigned", synthetic: true };
  const snapshot: QuestionSnapshot = { enterpriseId: "A", days: 7, asOf: "2026-11-29T07:00:00.000Z", from: "2026-11-22T07:00:00.000Z", to: "2026-11-29T07:00:00.000Z", timeZone: "Asia/Shanghai", synthetic: true, recordVisibility: "own-or-assigned",
    metrics: [], sources: [], sourceRecordIds: ["own", "assigned"] };
  const overview = { questionSnapshotInScope: async (...args: unknown[]) => { reads.push(args); return snapshot; } } as unknown as BusinessOverviewService;
  return { scope, snapshot, queries, reads, service: new ITradeQuestionSnapshotService(overview),
    setVisible: (next: typeof visible) => { visible = next; }, revoke: () => { assignments = []; } };
}
test("five fixed questions reuse original metric owner and the same authorized transaction", async () => {
  const f = fixture();
  for (const q of QUESTION_DEFINITIONS) {
    assert.equal(await f.service.read(f.scope, q.id), f.snapshot);
    assert.deepEqual(f.reads.at(-1), [f.scope, q.days, q.metrics]);
  }
  assert.equal(f.queries.length, 0);
});
test("snapshot read never admits real customer scope", () => {
  const f = fixture(); assert.throws(() => f.service.read({ ...f.scope, synthetic: false }, "q1"), ForbiddenException);
});
test("saved historical values do not recompute; original parent and assignment locks revalidate sources", async () => {
  const f = fixture(), before = structuredClone(f.snapshot); await f.service.assert(f.scope, f.snapshot);
  assert.deepEqual(f.snapshot, before); assert.ok(f.queries[0].includes("FOR SHARE OF r")); assert.ok(f.queries[1].includes("FOR SHARE OF a"));
  f.revoke(); await assert.rejects(f.service.assert(f.scope, f.snapshot), ForbiddenException);
});
test("previous source disappears even when the answer remains self-owned", async () => {
  const f = fixture(); f.setVisible([{ id: "own", kind: "marketing-task", ownerMemberId: "member" }]);
  await assert.rejects(f.service.assert(f.scope, f.snapshot), ForbiddenException);
});
test("additional newly authorized records do not invalidate immutable historical snapshots", async () => {
  const f = fixture(); f.setVisible([{ id: "own", kind: "marketing-task", ownerMemberId: "member" }, { id: "assigned", kind: "trade-document", ownerMemberId: "other" }, { id: "new", kind: "marketing-task", ownerMemberId: "member" }]);
  await f.service.assert(f.scope, f.snapshot);
});
test("foreign enterprise, duplicate/bad/oversized sources and escaped reference fail closed", async () => {
  const f = fixture();
  for (const patch of [{ enterpriseId: "B" }, { synthetic: false }, { sourceRecordIds: ["own", "own"] }, { sourceRecordIds: ["../secret"] },
    { sourceRecordIds: Array.from({ length: 501 }, (_, i) => "source-" + i) },
    { sources: [{ recordId: "foreign" }] }]) await assert.rejects(f.service.assert(f.scope, { ...f.snapshot, ...patch } as QuestionSnapshot), ForbiddenException);
});
