import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { chunkSource } from "../src/plugins/ai-itrade/knowledge-index/chunker";
import { createIndexFixture, sampleEnterpriseId } from "../src/plugins/ai-itrade/knowledge-index/contract-sample";
import type { IndexContext } from "../src/plugins/ai-itrade/knowledge-index/ports";
import { SqlKnowledgeIndexRepository } from "../src/plugins/ai-itrade/knowledge-index/repository";

async function fixture() {
  const original = createIndexFixture(); const built = await original.service.build(original.request, original.input());
  const ready = original.repository.rows.get(built.id)!;
  const row = { ...ready, state: "building" as const, active: false, chunkCount: 0 };
  const seen: { sql: string; values: readonly unknown[]; kind: string }[] = [];
  const queue: unknown[][] = [];
  const query = (kind: string, first: Prisma.Sql | TemplateStringsArray, values: unknown[]) => {
    const statement = "sql" in first ? first : Prisma.sql(first, ...values);
    seen.push({ kind, sql: statement.sql, values: statement.values });
  };
  const tx = {
    async $queryRaw(first: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) { query("query", first, values); return queue.shift() ?? []; },
    async $executeRaw(first: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) { query("execute", first, values); return 1; },
  };
  const c: IndexContext = { tx: tx as unknown as IndexContext["tx"], projectId: "project-A", enterpriseId: sampleEnterpriseId, workspaceId: "workspace-A", memberId: "member-A",
    claims: { sub: "member-A", sessionId: "session-A", tokenVersion: 2 }, visibility: "own" };
  return { repository: new SqlKnowledgeIndexRepository(), c, row, seen, queue, original };
}
test("SQL repository binds untrusted IDs, locks and keys as values in caller transaction", async () => {
  const f = await fixture(), malicious = "key'); DROP TABLE audit_log; --";
  await f.repository.lockRequest(f.c, malicious); await f.repository.lockSource(f.c, malicious);
  await f.repository.byKey(f.c, malicious); await f.repository.byId(f.c, malicious);
  await f.repository.latest(f.c, malicious); await f.repository.active(f.c, malicious);
  await f.repository.candidates(f.c, false, 501); await f.repository.candidates(f.c, true, 501);
  await f.repository.chunks(f.c, malicious);
  assert.equal(f.seen.length, 9);
  for (const call of f.seen) {
    assert.equal(call.sql.includes(malicious), false); assert.equal(call.sql.includes("$transaction"), false);
    if (!call.sql.includes("pg_advisory_xact_lock")) {
      assert.ok(call.values.includes("project-A")); assert.ok(call.values.includes(sampleEnterpriseId)); assert.ok(call.values.includes("workspace-A"));
    }
  }
  assert.ok(f.seen[2].values.includes("member-A")); assert.ok(f.seen[2].values.includes(malicious));
});
test("SQL insert persists bindings and metadata without original body; DB dates serialize to ISO", async () => {
  const f = await fixture(); await f.repository.insert(f.c, f.row);
  const call = f.seen[0]; assert.match(call.sql, /INSERT INTO public.ai_itrade_knowledge_index/);
  assert.ok(call.values.includes(f.row.source.documentId)); assert.ok(call.values.includes(f.row.contentDigest));
  assert.equal(call.values.includes(f.original.state.source.content), false);
  f.queue.push([{ ...f.row, createdAt: new Date(f.row.createdAt), updatedAt: new Date(f.row.updatedAt) }]);
  assert.equal((await f.repository.byId(f.c, f.row.id))!.createdAt, f.row.createdAt);
});
test("SQL complete checks latest, inserts one bounded metadata batch then changes active pointer and CAS", async () => {
  const f = await fixture(), s = f.original.state.source;
  f.queue.push([f.row]); const chunks = chunkSource(s.content, s.source, s.contentDigest);
  assert.equal(await f.repository.complete(f.c, f.row, chunks, f.row.updatedAt), true);
  assert.equal(f.seen.length, 4); assert.equal(f.seen[0].kind, "query");
  assert.match(f.seen[1].sql, /INSERT INTO public.ai_itrade_knowledge_index_chunk/);
  assert.match(f.seen[1].sql, /jsonb_to_recordset/); assert.ok(f.seen[1].values.includes(JSON.stringify(chunks)));
  assert.match(f.seen[2].sql, /SET active=false/); assert.match(f.seen[3].sql, /state='ready',active=true/);
  assert.match(f.seen[3].sql, /state='building' AND index_version=/);
  assert.equal(JSON.stringify(f.seen[1].values).includes(s.content), false);
});
test("SQL lost CAS writes nothing; failed attempt update never touches active predecessor/chunks", async () => {
  const f = await fixture(); f.queue.push([{ ...f.row, indexVersion: 2, id: "different" }]);
  assert.equal(await f.repository.complete(f.c, f.row, [], f.row.updatedAt), false);
  assert.equal(f.seen.length, 1);
  assert.equal(await f.repository.fail(f.c, f.row, "BUILD_FAILED", f.row.updatedAt), true);
  assert.match(f.seen[1].sql, /state='building' AND NOT active/);
  assert.equal(f.seen[1].sql.includes("SET active=false"), false);
  assert.equal(f.seen[1].sql.includes("knowledge_index_chunk"), false);
});
