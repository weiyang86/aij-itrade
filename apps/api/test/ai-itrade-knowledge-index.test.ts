import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import type { ClientRequest } from "../src/client-auth/client-auth.security";
import { knowledgeTerms, retrieveKnowledgeEvidence } from "../src/plugins/aij-ai/ai-knowledge-retrieval";
import { boundary, chunkSource, digest, sourceKey, wellFormed } from "../src/plugins/ai-itrade/knowledge-index/chunker";
import { createIndexFixture, sampleContent, sampleEnterpriseId, sampleSource, serializedContractSample } from "../src/plugins/ai-itrade/knowledge-index/contract-sample";

test("current source selector exposes only latest CAS metadata across a hidden old private revision", async () => {
  const f = createIndexFixture(), query = { enterpriseId: sampleEnterpriseId, page: "1", pageSize: "20" };
  const first = await f.service.build(f.request, f.input());
  f.state.source.source = { ...f.state.source.source, sourceRevision: 2 };
  f.state.source.content += "\n新版本：需要人工复核。";
  f.state.source.contentDigest = digest(f.state.source.content);
  assert.equal((await f.service.list(f.request, query)).total, 0);
  const sources = await f.service.sources(f.request, query);
  assert.equal(sources.items[0].source.sourceRevision, 2);
  assert.equal(sources.items[0].latestIndexVersion, first.indexVersion);
  const rebuilt = await f.service.build(f.request, f.input("new-source-v2", sources.items[0].latestIndexVersion));
  assert.equal(rebuilt.indexVersion, 2); assert.equal(rebuilt.source.sourceRevision, 2);
  assert.equal((await f.service.list(f.request, query)).total, 1);
});

test("authorized shared text keeps real saved page positions without granting author file metadata", async () => {
  const f = createIndexFixture(true);
  f.state.source.pages = [{ page: 1, start: 0, end: f.state.source.content.length }];
  f.state.source.parserVersion = "saved-parser/v1";
  f.state.source.fileId = null; f.state.source.fileChecksum = null;
  const built = await f.service.build(f.request, f.input());
  const chunks = await f.service.chunks(f.request, built.id, { enterpriseId: sampleEnterpriseId });
  const source = await f.service.source(f.request, built.id, chunks.items[0].id, { enterpriseId: sampleEnterpriseId });
  assert.equal(source.pages[0].page, 1); assert.equal(source.fileId, null); assert.equal(source.fileChecksum, null);
  assert.equal(source.content, f.state.source.content.slice(source.start, source.end));
});

test("persisted PDF page JSONB key ordering does not change actual chunk position equality", async () => {
  const f = createIndexFixture();
  f.state.source.pages = [{ page: 1, start: 0, end: f.state.source.content.length }];
  f.state.source.parserVersion = "saved-parser/v1";
  const built = await f.service.build(f.request, f.input());
  const chunks = f.repository.positions.get(built.id)!;
  f.repository.positions.set(built.id, chunks.map(c => ({ ...c, pages: c.pages.map(p => ({ end: p.end, page: p.page, start: p.start })) })));
  assert.equal((await f.service.chunks(f.request, built.id, { enterpriseId: sampleEnterpriseId })).total, built.chunkCount);
  f.repository.positions.set(built.id, chunks.map(c => ({ ...c, pages: c.pages.map(p => ({ ...p, end: p.end - 1 })) })));
  await assert.rejects(f.service.chunks(f.request, built.id, { enterpriseId: sampleEnterpriseId }), /Service Unavailable/);
});
import { buildInput, pageInput, searchInput, sourceSelector } from "../src/plugins/ai-itrade/knowledge-index/knowledge-index.dto";
import { projectIndex } from "../src/plugins/ai-itrade/knowledge-index/projection";

const e = { enterpriseId: sampleEnterpriseId }, p = { ...e, page: 1, pageSize: 20 };
test("UTF16 chunker exactly covers original saved slices, overlap and surrogate boundaries", () => {
  for (const content of ["😀".repeat(25000), "a".repeat(799) + "😀" + "中".repeat(1500), "界".repeat(50000), "短文", "x".repeat(680) + "😀".repeat(1000)]) {
    const source = sampleSource().source, chunks = chunkSource(content, source, digest(content));
    assert.ok(chunks.length <= 100); assert.equal(chunks[0].start, 0); assert.equal(chunks.at(-1)!.end, content.length);
    for (let n = 0; n < chunks.length; n++) {
      const c = chunks[n]; assert.ok(c.end - c.start <= 800); assert.ok(wellFormed(content.slice(c.start, c.end)));
      assert.ok(boundary(content, c.start) && boundary(content, c.end)); assert.deepEqual(c.terms, knowledgeTerms(content.slice(c.start, c.end)));
      if (n) assert.ok(chunks[n - 1].end - c.start >= 120 && chunks[n - 1].end - c.start <= 121);
    }
    assert.deepEqual(chunkSource(content, source, digest(content)), chunks);
    assert.notEqual(chunkSource(content, { ...source, sourceRevision: 2 }, digest(content))[0].id, chunks[0].id);
  }
});
test("chunker rejects bounds and malformed text without truncation; page and paragraph references are real offsets", () => {
  const s = sampleSource().source;
  for (const content of ["", " ", "x".repeat(50001), "\ud800", "\udfff", "a\0b"]) assert.throws(() => chunkSource(content, s, digest(content)));
  assert.throws(() => chunkSource("a", s, digest("b")));
  const content = "a".repeat(700) + "\n\n" + "b".repeat(700), pages = [{ page: 1, start: 0, end: 702 }, { page: 2, start: 702, end: 1402 }];
  const chunks = chunkSource(content, s, digest(content), pages);
  assert.deepEqual(chunks[0].pages, [{ page: 1, start: 0, end: 702 }, { page: 2, start: 702, end: 800 }]);
  assert.deepEqual(chunks[0].paragraphs, [1, 2]);
  for (const bad of [[{ page: 21, start: 0, end: 1 }], [{ page: 1, start: 0, end: 1500 }], [{ page: 1, start: 1, end: 0 }], [...pages, pages[0]]]) assert.throws(() => chunkSource(content, s, digest(content), bad));
  assert.throws(() => chunkSource("😀abc", s, digest("😀abc"), [{ page: 1, start: 0, end: 1 }]));
  assert.deepEqual(chunkSource("abc", s, digest("abc"), [{ page: 1, start: 0, end: 0 }, { page: 2, start: 0, end: 3 }])[0].pages,
    [{ page: 2, start: 0, end: 3 }]); // original PDF parser preserves blank pages as empty ranges
});
test("DTO rejects authority injection, ambiguous selectors, bad numeric/null values and invalid UTF16", () => {
  const f = createIndexFixture(); assert.deepEqual(buildInput(f.input()).source, f.state.source.source);
  for (const bad of [{ ...f.input(), actorMemberId: "other" }, { ...f.input(), expectedIndexVersion: "1" }, { ...f.input(), expectedIndexVersion: 0 },
    { ...f.input(), expectedIndexVersion: undefined }, { ...f.input(), requestKey: "key\n" }, { ...f.input(), source: { ...f.input().source, visibility: "all" } }]) assert.throws(() => buildInput(bad), BadRequestException);
  for (const bad of [{ ...p, page: "1e2" }, { ...p, pageSize: null }, { ...p, pageSize: 101 }, { ...p, page: [] }]) assert.throws(() => pageInput(bad), BadRequestException);
  assert.throws(() => sourceSelector({ ...f.state.source.source, kind: "shared" }), BadRequestException);
  assert.throws(() => sourceSelector({ ...f.state.source.source, publicationId: "24681357-2468-4468-8468-246813579abc" }), BadRequestException);
  assert.throws(() => searchInput({ ...p, query: "\ud800" }), BadRequestException);
});
test("actual service serializes persisted build, replay, pages, lexical hits and original chunk content", async () => {
  const s = await serializedContractSample();
  assert.equal(s.built.state, "ready"); assert.equal(s.built.indexVersion, 1); assert.equal(s.replay.id, s.built.id); assert.equal(s.replay.idempotentReplay, true);
  assert.equal(s.indexPage2.total, 1); assert.deepEqual(s.indexPage2.items, []);
  assert.equal(s.search.items.length, 1); assert.ok(s.search.items[0].matchingTerms.length >= 2); assert.equal(s.emptySearch.total, 0);
  assert.equal(s.chunkSource.content, sampleContent.slice(s.chunkSource.start, s.chunkSource.end));
  assert.equal(s.chunkSource.contentDigest, digest(sampleContent)); assert.equal(s.chunkSource.fileId, null);
  assert.equal(JSON.stringify(s.indexes).includes("requestKey"), false); assert.equal(JSON.stringify(s.sources).includes('"content":'), false);
});
test("original lexical policy normalization and coverage remain authoritative, with persisted positions", async () => {
  const f = createIndexFixture(); f.state.source.content = "ＡＩＪ refunds 退款期限为30天。";
  f.state.source.contentDigest = digest(f.state.source.content);
  await f.service.build(f.request, f.input());
  for (const query of ["AIJ refund", "退款期限是多少", "退款", "量子传送原理"]) {
    const original = retrieveKnowledgeEvidence(query, [{ id: "a", documentCode: "a", title: "a", content: f.state.source.content }]);
    const result = await f.service.search(f.request, { ...p, query });
    assert.equal(result.total > 0, original.result === "EVIDENCE_FOUND");
    if (result.total) assert.equal(result.items[0].evidenceCoverage, original.evidenceCoverage);
  }
});
test("query-only member can list/search/read active shared index, with no manage source-list leakage", async () => {
  const f = createIndexFixture(true), built = await f.service.build(f.request, f.input()); f.state.manage = false;
  assert.equal((await f.service.sources(f.request, p)).total, 1);
  assert.equal((await f.service.list(f.request, p)).items[0].capabilities.rebuild, false);
  assert.equal((await f.service.read(f.request, built.id, e)).capabilities.rebuild, false);
  const search = await f.service.search(f.request, { ...p, query: "退款期限是多少" }); assert.ok(search.total > 0);
  assert.equal((await f.service.source(f.request, built.id, search.items[0].id, e)).source.kind, "shared");
  await assert.rejects(f.service.sources(f.request, { ...p, purpose: "manage" }), ForbiddenException);
  await assert.rejects(f.service.build(f.request, f.input("second", 1)), ForbiddenException);
});
test("all derived reads reauthorize original source; withdrawal removes rows before count/page and detail rejects", async () => {
  const f = createIndexFixture(true), built = await f.service.build(f.request, f.input());
  const chunks = await f.service.chunks(f.request, built.id, p); f.state.withdrawn = true;
  assert.equal((await f.service.list(f.request, p)).total, 0);
  assert.equal((await f.service.search(f.request, { ...p, query: "退款期限是多少" })).total, 0);
  await assert.rejects(f.service.read(f.request, built.id, e), NotFoundException);
  await assert.rejects(f.service.chunks(f.request, built.id, p), NotFoundException);
  await assert.rejects(f.service.source(f.request, built.id, chunks.items[0].id, e), NotFoundException);
  await assert.rejects(f.service.build(f.request, f.input()), NotFoundException);
});
test("private source revision change invalidates old active index rather than serving stale content", async () => {
  const f = createIndexFixture(), built = await f.service.build(f.request, f.input());
  f.state.source.source = { ...f.state.source.source, sourceRevision: 2 };
  assert.equal((await f.service.list(f.request, p)).total, 0);
  assert.equal((await f.service.search(f.request, { ...p, query: "退款期限是多少" })).total, 0);
  await assert.rejects(f.service.read(f.request, built.id, e), NotFoundException);
  const next = await f.service.build(f.request, f.input("revision2", 1)); assert.equal(next.indexVersion, 2);
});
test("request idempotency and source CAS preserve one current ready version", async () => {
  const f = createIndexFixture(), built = await f.service.build(f.request, f.input());
  assert.equal(f.repository.rows.size, 1); await f.service.build(f.request, f.input()); assert.equal(f.repository.rows.size, 1);
  await assert.rejects(f.service.build(f.request, f.input("index-build-001", 1)), ConflictException);
  await assert.rejects(f.service.build(f.request, f.input("other", null)), ConflictException);
  const next = await f.service.build(f.request, f.input("other", 1)); assert.equal(next.indexVersion, 2);
  assert.equal([...f.repository.rows.values()].filter(r => r.active).length, 1); assert.equal(f.repository.rows.get(built.id)!.active, false);
  assert.equal(sourceKey(built.source), sourceKey({ ...built.source, sourceRevision: 99 }));
});
test("intentional pure chunk failure persists failed attempt without changing valid predecessor", async () => {
  const f = createIndexFixture(), built = await f.service.build(f.request, f.input());
  // Same saved text would be valid; synthetic oversized next immutable owner version cannot be indexed.
  f.state.source.content = "x".repeat(50001); f.state.source.contentDigest = digest(f.state.source.content);
  f.state.source.source = { ...f.state.source.source, sourceRevision: 2 };
  const failed = await f.service.build(f.request, f.input("oversized", 1));
  assert.equal(failed.state, "failed"); assert.equal(failed.failureCode, "SOURCE_LIMIT"); assert.equal(failed.active, false);
  assert.equal(f.repository.rows.get(built.id)!.active, true); assert.equal(f.repository.positions.has(failed.id), false);
  assert.equal((await f.service.search(f.request, { ...p, query: "退款期限是多少" })).total, 0); // invalid predecessor is never served
});
test("insert failure rolls back partial chunks and records failed rebuild while old valid index remains queryable", async () => {
  const f = createIndexFixture(), built = await f.service.build(f.request, f.input()); f.repository.failComplete = true;
  await assert.rejects(f.service.build(f.request, f.input("failed", 1)), /Synthetic chunk insert failure/);
  const failed = [...f.repository.rows.values()].find(r => r.requestKey === "failed")!;
  assert.equal(failed.state, "failed"); assert.equal(failed.failureCode, "BUILD_FAILED"); assert.equal(f.repository.positions.has(failed.id), false);
  assert.equal(f.repository.rows.get(built.id)!.active, true);
  assert.ok((await f.service.search(f.request, { ...p, query: "退款期限是多少" })).total > 0);
});
test("original success audit rollback prevents partial active switch and preserves durable failure marker", async () => {
  const f = createIndexFixture(), built = await f.service.build(f.request, f.input());
  f.state.failAuditOn = f.state.calls + 2;
  await assert.rejects(f.service.build(f.request, f.input("audit-fail", 1)), /Synthetic original audit failure/);
  const failed = [...f.repository.rows.values()].find(r => r.requestKey === "audit-fail")!;
  assert.equal(failed.state, "failed"); assert.equal(f.repository.positions.has(failed.id), false); assert.equal(f.repository.rows.get(built.id)!.active, true);
  assert.ok(f.seen.every(v => v.event.startsWith("enterprise-knowledge.index-")));
  assert.equal(new Set(f.seen.map(v => v.tx)).size, 1);
});
test("source mutation after preparation fails submit recheck and keeps no derived chunks", async () => {
  const f = createIndexFixture();
  f.state.sourceReadHook = () => { if (f.state.reads === 2) f.state.source.source = { ...f.state.source.source, sourceRevision: 2 }; };
  await assert.rejects(f.service.build(f.request, f.input()), NotFoundException);
  assert.equal([...f.repository.rows.values()][0].state, "failed"); assert.equal(f.repository.positions.size, 0);
});
test("competing latest attempt fails final CAS and cannot perform a partial active switch", async () => {
  const f = createIndexFixture();
  f.repository.beforeComplete = row => f.repository.rows.set("competing", { ...row, id: "12345678-1234-4234-8234-123456789abc", indexVersion: row.indexVersion + 1, requestKey: "competing" });
  await assert.rejects(f.service.build(f.request, f.input()), ConflictException);
  assert.equal(f.repository.positions.size, 0); assert.equal([...f.repository.rows.values()].filter(r => r.active).length, 0);
});
test("anonymous, denied permission and foreign enterprise requests never receive derived data", async () => {
  const f = createIndexFixture();
  await assert.rejects(f.service.list({} as ClientRequest, p), UnauthorizedException);
  await assert.rejects(f.service.list(f.request, { ...p, enterpriseId: "enterprise-B" }), ForbiddenException);
  f.state.query = false; await assert.rejects(f.service.search(f.request, { ...p, query: "退款期限是多少" }), ForbiddenException);
  assert.equal(f.repository.rows.size, 0);
});
test("production projection whitelists metadata and rejects invalid index state", async () => {
  const f = createIndexFixture(), built = await f.service.build(f.request, f.input());
  const result = projectIndex({ ...built, dangerous: "secret" } as typeof built, false);
  assert.equal("dangerous" in result, false); assert.equal(result.capabilities.rebuild, false);
  assert.throws(() => projectIndex({ ...built, state: "failed", active: true }, true));
});
