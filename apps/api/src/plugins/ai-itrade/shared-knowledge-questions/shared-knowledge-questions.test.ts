import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, GoneException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { PluginEnabledGuard } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { SharedKnowledgeQuestionsController } from "./shared-knowledge-questions.controller";
import { SharedKnowledgeQuestionsService } from "./shared-knowledge-questions.service";
import { SharedKnowledgePageDto, SharedKnowledgeSubmitDto, sharedKnowledgeId, sharedKnowledgeInput } from "./shared-knowledge-questions.dto";
import { sampleEnterpriseId, sampleQuestion, sampleQuestionId, sampleRequest, sampleService, sampleSource, sampleSubmit, serializedContractSample } from "./contract-sample";
import type { SharedKnowledgeQuestionsOwner, SharedKnowledgeOwnerContext } from "./owner.port";

const enterprise = { enterpriseId: sampleEnterpriseId };
test("actual DTO/service serialization supplies B13 SharingPage sources and history, including empty second page", async () => {
  const v = await serializedContractSample();
  assert.deepEqual(Object.keys(v.sources).sort(), ["items", "page", "pageSize", "total"]);
  assert.equal(v.sources.items[0].id, sampleSource().id); assert.equal(v.sources.items[0].source.documentId, sampleSource().documentId);
  assert.deepEqual(v.sourcePage2, { items: [], page: 2, pageSize: 20, total: 1 });
  assert.equal(v.history.items[0].question.id, v.detail.question.id); assert.equal(v.submitted.query, "需要核实什么?");
  assert.equal(v.original.original.sourceState, "PUBLISHED_VERSION"); assert.equal(v.exported.format, "ai-itrade-shared-knowledge-question/v1");
  assert.equal(v.detail.question.runtime.traceId, "original-trace-001");
});
test("DTO accepts actual cuid/uuid without rewriting, defaults 20 and normalizes before 1..500 bound", () => {
  assert.equal(sharedKnowledgeId(sampleQuestionId), sampleQuestionId); assert.equal(sharedKnowledgeId(sampleSource().id), sampleSource().id);
  const d = sharedKnowledgeInput(SharedKnowledgeSubmitDto, { ...sampleSubmit(), question: "　Ａ？　", idempotencyKey: "a".repeat(128) });
  assert.equal(d.question, "A?");
  assert.equal(sharedKnowledgeInput(SharedKnowledgePageDto, enterprise).pageSize, 20);
  assert.deepEqual({ ...sharedKnowledgeInput(SharedKnowledgePageDto, { ...enterprise, page: "2", pageSize: "100" }) }, { ...enterprise, page: 2, pageSize: 100 });
  assert.equal(sharedKnowledgeInput(SharedKnowledgeSubmitDto, { ...sampleSubmit(), question: "问".repeat(500) }).question.length, 500);
  for (const patch of [{ question: " " }, { question: "x\0x" }, { question: "问".repeat(501) }, { question: "ﬃ".repeat(167) },
    { idempotencyKey: "k".repeat(129) }, { idempotencyKey: "key\n" }, { publicationId: "bad\n" }, { publicationId: null }]) {
    assert.throws(() => sharedKnowledgeInput(SharedKnowledgeSubmitDto, { ...sampleSubmit(), ...patch }), BadRequestException);
  }
});
test("DTO rejects body, revision, role and scope injection, arrays, null and pagination coercion", () => {
  for (const key of ["content", "answer", "sourceRevision", "sourceDigest", "sourceDocumentId", "workspaceId", "memberId", "role", "visibility", "__proto__", "constructor"]) {
    assert.throws(() => sharedKnowledgeInput(SharedKnowledgeSubmitDto, { ...sampleSubmit(), [key]: "forged" }), BadRequestException);
  }
  for (const page of [true, [], ["1"], "1e2", "01", "1.0", "1\n", 0, 10001, null]) assert.throws(() => sharedKnowledgeInput(SharedKnowledgePageDto, { ...enterprise, page }), BadRequestException);
  for (const value of [null, [], Object.assign(Object.create({ injected: true }), sampleSubmit())]) assert.throws(() => sharedKnowledgeInput(SharedKnowledgeSubmitDto, value), BadRequestException);
  assert.throws(() => sharedKnowledgeInput(SharedKnowledgePageDto, { ...enterprise, pageSize: 101 }), BadRequestException);
});
test("missing or incomplete root owner returns 503 on every entry including empty directory", async () => {
  for (const owner of [undefined, {} as SharedKnowledgeQuestionsOwner]) {
    const s = new SharedKnowledgeQuestionsService(owner), r = sampleRequest();
    for (const operation of [() => s.sources(r, enterprise), () => s.list(r, enterprise), () => s.submit(r, sampleSubmit()),
      () => s.read(r, sampleQuestionId, enterprise), () => s.source(r, sampleQuestionId, enterprise), () => s.export(r, sampleQuestionId, enterprise)]) {
      await assert.rejects(operation(), e => e instanceof ServiceUnavailableException && e.getStatus() === 503);
    }
  }
});
test("actual session and own visibility are passed unchanged; client scope is never promoted", async () => {
  let context: SharedKnowledgeOwnerContext | undefined, input: unknown;
  const r = sampleRequest(), s = sampleService({ async submit(c, i) { context = c; input = i; return sampleQuestion(); } });
  await s.submit(r, sampleSubmit());
  assert.equal(context!.request, r); assert.deepEqual(context!.claims, r.clientClaims); assert.equal(Object.isFrozen(context!.claims), true);
  assert.equal(context!.visibility, "own"); assert.equal(context!.correlationId, "cid-contract-sample"); assert.equal("workspaceId" in context!, false);
  assert.deepEqual(input, { publicationId: sampleSource().id, question: "需要核实什么?", idempotencyKey: "shared-key-001" });
});
test("identity is checked before delegation and after await", async () => {
  let calls = 0; const r = sampleRequest(), s = sampleService({ async readQuestion() { calls++; r.clientClaims = { ...r.clientClaims!, tokenVersion: 9 }; return sampleQuestion(); } });
  await assert.rejects(s.read({} as ClientRequest, sampleQuestionId, enterprise), UnauthorizedException); assert.equal(calls, 0);
  await assert.rejects(s.read(r, sampleQuestionId, enterprise), UnauthorizedException); assert.equal(calls, 1);
});
test("root denial, stale publication/idempotency and retention are propagated without retries", async () => {
  for (const ErrorType of [ForbiddenException, NotFoundException, ConflictException, GoneException]) {
    let count = 0; const deny = async () => { count++; throw new ErrorType(); };
    const s = sampleService({ listSources: deny, submit: deny, listQuestions: deny, readQuestion: deny, source: deny, exportQuestion: deny });
    for (const operation of [() => s.sources(sampleRequest(), enterprise), () => s.submit(sampleRequest(), sampleSubmit()), () => s.list(sampleRequest(), enterprise),
      () => s.read(sampleRequest(), sampleQuestionId, enterprise), () => s.source(sampleRequest(), sampleQuestionId, enterprise), () => s.export(sampleRequest(), sampleQuestionId, enterprise)]) await assert.rejects(operation(), ErrorType);
    assert.equal(count, 6);
  }
});
test("projection rejects withdrawn/replaced, foreign enterprise and corrupt exact version metadata", async () => {
  for (const patch of [{ status: "withdrawn" }, { current: false }, { enterpriseId: "enterprise-B" }, { sourceDigest: "f".repeat(64) }, { sourceRevision: 7 }]) {
    const s = sampleService({ async listSources(_c, p) { return { ...p, total: 1, items: [{ ...sampleSource(), ...patch } as ReturnType<typeof sampleSource>] }; } });
    await assert.rejects(s.sources(sampleRequest(), enterprise), ServiceUnavailableException);
  }
  for (const patch of [{ pageSize: 100 }, { page: 2 }, { total: 0 }, { items: [sampleSource(), sampleSource()] }]) {
    await assert.rejects(sampleService({ async listSources(_c, p) { return { ...p, total: 1, items: [sampleSource()], ...patch }; } }).sources(sampleRequest(), enterprise), ServiceUnavailableException);
  }
});
test("projection strips arbitrary owner properties and rejects unbound evidence/premature answer/checksum", async () => {
  const s = sampleService({ async readQuestion() { return { ...sampleQuestion(), secret: "PRIVATE", question: { ...sampleQuestion().question, billing: "PRIVATE" } }; } });
  assert.equal(JSON.stringify(await s.read(sampleRequest(), sampleQuestionId, enterprise)).includes("PRIVATE"), false);
  for (const status of ["queued", "running", "failed", "refused"] as const) assert.equal((await sampleService({ async readQuestion() { return sampleQuestion(status); } }).read(sampleRequest(), sampleQuestionId, enterprise)).question.answer, null);
  const wrong = sampleQuestion();
  await assert.rejects(sampleService({ async readQuestion() { return { ...wrong, question: { ...wrong.question, citations: [{ ...wrong.question.citations[0], documentId: "cotherdocument0000000001" }] } }; } }).read(sampleRequest(), sampleQuestionId, enterprise), ServiceUnavailableException);
  await assert.rejects(sampleService({ async readQuestion() { return { ...sampleQuestion("running"), question: { ...sampleQuestion("running").question, answer: "premature" } }; } }).read(sampleRequest(), sampleQuestionId, enterprise), ServiceUnavailableException);
  const good = await sampleService().source(sampleRequest(), sampleQuestionId, enterprise);
  await assert.rejects(sampleService({ async source() { return { ...good, original: { ...good.original, checksum: "0".repeat(64) } }; } }).source(sampleRequest(), sampleQuestionId, enterprise), ServiceUnavailableException);
});
test("controller retains original guards, independent export event, no-store, origin check and S1 base", async () => {
  const C = SharedKnowledgeQuestionsController, s = sampleService(), c = new C(s, new ConfigService({ webUrl: "http://localhost:3655" }));
  assert.equal(Reflect.getMetadata("path", C), "client/plugins/ai-itrade/shared-knowledge-questions");
  assert.deepEqual(Reflect.getMetadata("__guards__", C), [ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard]);
  for (const name of ["sources", "submit", "list", "read", "source", "export"] as const) {
    const fn = C.prototype[name], descriptor = Reflect.getMetadata(ITRADE_ENTRY_AUDIT, fn);
    assert.equal(descriptor.event, "enterprise-knowledge.shared-question-" + (name === "submit" ? "operate" : name === "export" ? "export" : "view"));
    assert.ok(Reflect.getMetadata("__headers__", fn).some((h: { name: string; value: string }) => h.name === "Cache-Control" && h.value === "private, no-store"));
  }
  const r = sampleRequest(); r.headers.origin = "https://foreign.example"; assert.throws(() => c.submit(r, sampleSubmit()), ForbiddenException);
  assert.equal((await c.submit(sampleRequest(), sampleSubmit())).question.id, sampleQuestionId);
});
