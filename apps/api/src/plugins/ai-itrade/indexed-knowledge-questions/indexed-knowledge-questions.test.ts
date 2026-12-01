import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, GoneException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { IndexedKnowledgeQuestionsController } from "./indexed-knowledge-questions.controller";
import { IndexedKnowledgeQuestionsService } from "./indexed-knowledge-questions.service";
import { enterpriseInput, indexedId, pageInput, submitInput } from "./indexed-knowledge-questions.dto";
import { sampleChunk, sampleContent, sampleEnterpriseId, sampleIndex, sampleQuestion, sampleQuestionId, sampleRequest, sampleService, sampleSubmit, serializedContractSample } from "./contract-sample";
import { projectQuestion } from "./projection";
import type { IndexedKnowledgeQuestionsOwner, IndexedQuestionContext } from "./owner.port";

const e = { enterpriseId: sampleEnterpriseId };
type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
const mutableChunk = () => structuredClone(sampleChunk()) as Mutable<ReturnType<typeof sampleChunk>>;
test("real DTO/service/projection JSON producer preserves original page, Run/Trace, exact UTF16 and PDF metadata", async () => {
  const v = await serializedContractSample();
  assert.deepEqual(Object.keys(v.indexes).sort(), ["items", "page", "pageSize", "total"]);
  assert.deepEqual(v.indexPage2, { items: [], total: 1, page: 2, pageSize: 20 });
  assert.equal(v.submitted.mode, "chunk-lexical/v1"); assert.equal(v.submitted.query, "产品交付周期?");
  assert.equal(v.history.items[0].question.id, v.detail.question.id); assert.equal(v.detail.question.runtime.traceId, "original-trace-001");
  const c = v.citation.chunk; assert.equal(c.content.length, c.end - c.start); assert.equal(c.content, sampleContent);
  assert.equal(c.pages[0].page, 1); assert.equal(v.detail.inputChunks[0].id, c.id);
  assert.equal(v.detail.question.citations[0].locations[0].text, c.content);
  assert.equal("capabilities" in v.detail.index, false);
});
test("strict input allows only enterprise/index/query/request key, canonical pagination and NFKC", () => {
  assert.equal(submitInput({ ...sampleSubmit(), query: "　Ａ？　" }).query, "A?");
  assert.equal(indexedId(sampleIndex().id.toUpperCase()), sampleIndex().id);
  assert.equal(pageInput(e).pageSize, 20); assert.equal(pageInput({ ...e, page: "2", pageSize: "100" }).pageSize, 100);
  assert.equal(submitInput({ ...sampleSubmit(), query: "问".repeat(500) }).query.length, 500);
  for (const key of ["source", "inputChunks", "evidence", "answer", "sourceRevision", "publicationId", "memberId", "workspaceId", "visibility", "model", "constructor", "__proto__"]) {
    assert.throws(() => submitInput({ ...sampleSubmit(), [key]: "forged" }), BadRequestException);
  }
  for (const query of [" ", "a\0b", "\ud800", "问".repeat(501), "ﬃ".repeat(167)]) assert.throws(() => submitInput({ ...sampleSubmit(), query }), BadRequestException);
  for (const page of [0, 10001, "01", "1e1", "1.0", "1\n", true, [], null]) assert.throws(() => pageInput({ ...e, page }), BadRequestException);
  for (const v of [null, [], Object.assign(Object.create({ inherited: true }), e), { ...e, [Symbol("x")]: true }]) assert.throws(() => enterpriseInput(v), BadRequestException);
});
test("missing/incomplete root bridge fails closed on every entry", async () => {
  for (const owner of [undefined, {} as IndexedKnowledgeQuestionsOwner]) {
    const s = new IndexedKnowledgeQuestionsService(owner), r = sampleRequest();
    for (const call of [() => s.indexes(r, e), () => s.submit(r, sampleSubmit()), () => s.list(r, e),
      () => s.read(r, sampleQuestionId, e), () => s.citation(r, sampleQuestionId, sampleChunk().id, e)]) await assert.rejects(call(), ServiceUnavailableException);
  }
});
test("facade passes real frozen identity/own context and minimal owner input, then checks identity after await", async () => {
  let captured: IndexedQuestionContext | undefined, input: unknown;
  const r = sampleRequest(), s = sampleService({ async submit(c, i) { captured = c; input = i; return sampleQuestion(); } });
  await s.submit(r, sampleSubmit()); assert.equal(captured!.request, r); assert.deepEqual(captured!.claims, r.clientClaims);
  assert.equal(Object.isFrozen(captured), true); assert.equal(Object.isFrozen(captured!.claims), true); assert.equal(captured!.visibility, "own");
  assert.equal("workspaceId" in captured!, false); assert.equal(captured!.correlationId, "cid-indexed-contract");
  assert.deepEqual(input, { indexId: sampleIndex().id, query: "产品交付周期?", requestKey: "indexed-key-001" });
  await assert.rejects(s.read({} as ClientRequest, sampleQuestionId, e), UnauthorizedException);
  const changed = sampleService({ async readQuestion() { r.clientClaims = { ...r.clientClaims!, tokenVersion: 8 }; return sampleQuestion(); } });
  await assert.rejects(changed.read(r, sampleQuestionId, e), UnauthorizedException);
});
test("root original source/permission/retention/idempotency denials propagate on history and citation", async () => {
  for (const error of [new ForbiddenException(), new NotFoundException(), new GoneException(), new ConflictException()]) {
    const s = sampleService({ async readQuestion() { throw error; }, async citation() { throw error; }, async submit() { throw error; } });
    for (const call of [() => s.read(sampleRequest(), sampleQuestionId, e), () => s.citation(sampleRequest(), sampleQuestionId, sampleChunk().id, e),
      () => s.submit(sampleRequest(), sampleSubmit())]) await assert.rejects(call(), actual => actual === error);
  }
});
test("new selectors require active index, immutable history survives rebuild while original owner permits it", async () => {
  const old = { ...sampleQuestion(), index: { ...sampleIndex(), active: false } };
  assert.equal(projectQuestion(old).index.active, false);
  await assert.rejects(sampleService({ async listIndexes(_c, p) { return { ...p, total: 1, items: [old.index] }; } }).indexes(sampleRequest(), e), ServiceUnavailableException);
  assert.equal((await sampleService({ async readQuestion() { return old; } }).read(sampleRequest(), sampleQuestionId, e)).index.id, old.index.id);
});
test("producer rejects unbound chunks, surrogate/UTF16 tampering, false citation text/excerpt, duplicate and >4 inputs", () => {
  const changes: ((q: Mutable<ReturnType<typeof sampleQuestion>>) => void)[] = [
    q => { q.mode = "vectors/v1" as typeof q.mode; }, q => { q.inputChunks = []; }, q => { q.inputChunks = Array(5).fill(sampleChunk()); },
    q => { q.inputChunks = [mutableChunk(), mutableChunk()]; }, q => { q.inputChunks = [{ ...mutableChunk(), indexVersion: 2 }]; },
    q => { q.inputChunks = [{ ...mutableChunk(), source: { ...sampleChunk().source, documentId: "another-document" } }]; },
    q => { q.inputChunks = [{ ...mutableChunk(), content: "伪造" }]; }, q => { q.inputChunks = [{ ...mutableChunk(), end: sampleChunk().end - 1 }]; },
    q => { q.question.citations = [{ ...q.question.citations[0], excerpt: "未提供的内容" }]; },
    q => { q.question.citations = [{ ...q.question.citations[0], locations: [{ start: 0, end: 2, text: "伪造" }] }]; },
    q => { q.question.citations = [{ ...q.question.citations[0], documentId: "foreign-document" }]; },
    q => { q.inputChunks = [{ ...mutableChunk(), pages: [{ page: 1, start: 0, end: 50000 }] }]; },
  ];
  for (const change of changes) { const q = structuredClone(sampleQuestion()) as Mutable<ReturnType<typeof sampleQuestion>>; change(q); assert.throws(() => projectQuestion(q), ServiceUnavailableException); }
});
test("queued/running/failed/refused retain original states and never present accepted answer; strips owner internals", async () => {
  for (const status of ["queued", "running", "failed", "refused"] as const) {
    const q = await sampleService({ async readQuestion() { return sampleQuestion(status); } }).read(sampleRequest(), sampleQuestionId, e);
    assert.equal(q.question.status, status); assert.equal(q.question.answer, null);
  }
  const q = sampleQuestion(), dirty = Object.assign(q, { credentials: "hidden" });
  Object.assign(dirty.question.runtime!, { provider: "hidden", usage: { cost: "hidden" } });
  const value = projectQuestion(dirty); assert.equal("credentials" in value, false); assert.equal("usage" in value.question.runtime!, false);
});
test("controller reuses original guards/audit/no-store and rejects cross-origin submit before owner", () => {
  const guards = Reflect.getMetadata("__guards__", IndexedKnowledgeQuestionsController);
  assert.deepEqual(guards, [ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard]);
  assert.equal(Reflect.getMetadata("path", IndexedKnowledgeQuestionsController), "client/plugins/ai-itrade/indexed-knowledge-questions");
  for (const method of ["indexes", "submit", "list", "read", "citation"] as const) {
    const handler = IndexedKnowledgeQuestionsController.prototype[method];
    assert.equal(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, handler).kind, "enterprise-knowledge");
    assert.ok(Reflect.getMetadata("__headers__", handler).some((h: { name: string; value: string }) => h.name === "Cache-Control" && h.value === "private, no-store"));
  }
  const controller = new IndexedKnowledgeQuestionsController(sampleService(), new ConfigService({ webUrl: "http://localhost:3655" }));
  const r = sampleRequest(); r.headers.origin = "https://untrusted.example";
  assert.throws(() => controller.submit(r, sampleSubmit()), ForbiddenException);
});
