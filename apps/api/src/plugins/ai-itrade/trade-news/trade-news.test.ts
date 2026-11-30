import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, GoneException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { PluginEnabledGuard } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { TradeNewsController } from "./trade-news.controller";
import { TradeNewsService } from "./trade-news.service";
import { TradeNewsSourcesDto, TradeNewsSubmitDto, tradeNewsInput } from "./trade-news.dto";
import type { TradeNewsOwner, TradeNewsOwnerContext } from "./owner.port";
import type { TradeNewsQuestion, TradeNewsSource } from "./types";

const did = "cnewsdocument000000000001", qid = "cnewsquestion000000000001", stamp = "2026-11-30T00:00:00.000Z";
const enterprise = { enterpriseId: "enterprise-A" }, content = "合成设备资料：交付周期需要人工核实。";
const source = (): TradeNewsSource => ({ sourceDocumentId: did, sourceRevision: 2, category: "newspaper", sampleDate: "2026-11-30",
  documentCode: "synthetic-news", title: "合成资讯", updatedAt: stamp, synthetic: true });
const evidence = () => ({ documentId: did, documentCode: "synthetic-news", title: "合成资讯", updatedAt: stamp, excerpt: content,
  evidenceCoverage: 1, locations: [{ start: 0, end: content.length, text: content }] });
const question = (status: TradeNewsQuestion["question"]["status"] = "answered"): TradeNewsQuestion => ({ source: source(), query: "需要核实什么？".normalize("NFKC"), question: {
  id: qid, status, answer: status === "answered" ? "请核实交付周期。" : null, citations: status === "refused" ? [] : [evidence()],
  refusalCode: status === "refused" ? "INSUFFICIENT_EVIDENCE" : null, failureCode: null, idempotentReplay: false, createdAt: stamp, updatedAt: stamp } });
const request = () => ({ client: { id: "member-A" }, clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 2 }, correlationId: "cid-test",
  headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" }, workspaceContext: { workspaceId: "forged" } }) as unknown as ClientRequest;
const submit = () => ({ ...enterprise, sourceDocumentId: did, sourceRevision: 2, question: "需要核实什么？", idempotencyKey: "key.001" });
function fixture(patch: Partial<TradeNewsOwner> = {}) {
  const calls: { name: string; context: TradeNewsOwnerContext; input: unknown }[] = [];
  const page = <T>(items: T[]) => ({ items, total: items.length, page: 1, pageSize: 20 });
  const implementations: TradeNewsOwner = {
    async listSources() { return page([source()]); }, async submit() { return question(); },
    async listQuestions() { const q = question(); return page([{ source: q.source, query: q.query, question: q.question }]); },
    async readQuestion() { return question(); }, async source() { return { source: source(), original: { documentId: did, questionId: qid, documentCode: "synthetic-news",
      title: "合成资讯", updatedAt: stamp, content, excerpt: content, checksum: createHash("sha256").update(content).digest("hex"), sourceState: "CURRENT", locations: evidence().locations } }; },
    async exportQuestion() { const q = question(); return { format: "ai-itrade-trade-news/v1", ...enterprise, exportedAt: stamp, source: q.source,
      questionId: qid, question: q.query, status: q.question.status, answer: q.question.answer, citations: q.question.citations, createdAt: stamp }; }, ...patch,
  };
  const owner = new Proxy(implementations, { get(target, name: keyof TradeNewsOwner) {
    return (context: TradeNewsOwnerContext, input: never) => { calls.push({ name, context, input }); return target[name](context, input); };
  } });
  const service = new TradeNewsService(owner);
  return { service, calls, controller: new TradeNewsController(service, new ConfigService({ webUrl: "http://localhost:3655" })) };
}
test("strict DTO accepts original CUID, exact 500-char/128-key bounds and URL pagination only", () => {
  assert.equal(tradeNewsInput(TradeNewsSubmitDto, { ...submit(), question: "问".repeat(500), idempotencyKey: "a".repeat(128) }).sourceRevision, 2);
  assert.deepEqual({ ...tradeNewsInput(TradeNewsSourcesDto, { ...enterprise, category: "policy", page: "2", pageSize: "100" }) }, { ...enterprise, page: 2, pageSize: 100, category: "policy" });
  for (const category of ["newspaper", "industry", "policy"]) assert.equal(tradeNewsInput(TradeNewsSourcesDto, { ...enterprise, category }).category, category);
  assert.equal(tradeNewsInput(TradeNewsSourcesDto, enterprise).category, undefined);
});
test("all DTOs reject extra trusted fields, null, prototype, arrays and coercion", () => {
  for (const key of ["workspaceId", "projectId", "memberId", "role", "answer", "content", "category", "sampleDate", "statistics", "__proto__", "constructor", "prototype"]) {
    assert.throws(() => tradeNewsInput(TradeNewsSubmitDto, { ...submit(), [key]: "forged" }), BadRequestException);
  }
  for (const patch of [{ sourceDocumentId: "123e4567-e89b-12d3-a456-426614174000" }, { sourceRevision: "2" }, { sourceRevision: 0 }, { sourceRevision: 1.5 },
    { sourceRevision: null }, { question: " " }, { question: "x\0x" }, { question: "x".repeat(501) }, { idempotencyKey: "k".repeat(129) }, { idempotencyKey: "key\n" }]) {
    assert.throws(() => tradeNewsInput(TradeNewsSubmitDto, { ...submit(), ...patch }), BadRequestException);
  }
  for (const page of [true, [], ["1"], "1e2", "1.0", "01", "1\n", 0, 10001]) assert.throws(() => tradeNewsInput(TradeNewsSourcesDto, { ...enterprise, category: "newspaper", page }), BadRequestException);
  assert.throws(() => tradeNewsInput(TradeNewsSubmitDto, Object.assign(Object.create({ injected: true }), submit())), BadRequestException);
});
test("missing/incomplete real owner fails construction with clear configuration error", () => {
  assert.throws(() => new TradeNewsService(), /ITRADE_TRADE_NEWS_OWNER_NOT_CONFIGURED/);
  assert.throws(() => new TradeNewsService({} as TradeNewsOwner), /ITRADE_TRADE_NEWS_OWNER_NOT_CONFIGURED/);
});
test("original owner normalization of Unicode punctuation and whitespace is accepted without inventing an error", async () => {
  const f = fixture();
  const result = await f.service.submit(request(), { ...submit(), question: "  需要核实什么？  " });
  assert.equal(result.query, "需要核实什么?"); assert.equal(result.question.status, "answered");
});
test("six operations delegate immutable claims + request to required owner, with own visibility and no client scope", async () => {
  const f = fixture(), r = request(), s = f.service;
  await s.sources(r, { ...enterprise, category: "newspaper" }); await s.submit(r, submit()); await s.list(r, enterprise);
  await s.read(r, qid, enterprise); await s.source(r, qid, enterprise); await s.export(r, qid, enterprise);
  assert.deepEqual(f.calls.map(c => c.name), ["listSources", "submit", "listQuestions", "readQuestion", "source", "exportQuestion"]);
  for (const { context } of f.calls) {
    assert.equal(context.request, r); assert.deepEqual(context.claims, r.clientClaims); assert.equal(Object.isFrozen(context.claims), true);
    assert.equal(context.enterpriseId, enterprise.enterpriseId); assert.equal(context.visibility, "own"); assert.equal(context.correlationId, "cid-test");
    assert.equal("workspaceId" in context, false); assert.equal("projectId" in context, false);
  }
  assert.deepEqual(f.calls[1].input, { sourceDocumentId: did, sourceRevision: 2, question: "需要核实什么？", idempotencyKey: "key.001" });
});
test("anonymous/mismatched identity is denied before owner; mid-await changed identity is denied after", async () => {
  const f = fixture(); await assert.rejects(f.service.read({} as ClientRequest, qid, enterprise), UnauthorizedException); assert.equal(f.calls.length, 0);
  const r = request(), changed = fixture({ async readQuestion() { r.clientClaims = { ...r.clientClaims!, tokenVersion: 99 }; return question(); } });
  await assert.rejects(changed.service.read(r, qid, enterprise), UnauthorizedException);
});
test("original 403, source removed/disabled 404, stale version 409 and retention 410 propagate unchanged", async () => {
  for (const ErrorType of [ForbiddenException, NotFoundException, ConflictException, GoneException]) {
    const f = fixture({ async source() { throw new ErrorType(); }, async exportQuestion() { throw new ErrorType(); }, async submit() { throw new ErrorType(); } });
    await assert.rejects(f.service.source(request(), qid, enterprise), ErrorType);
    await assert.rejects(f.service.export(request(), qid, enterprise), ErrorType);
    await assert.rejects(f.service.submit(request(), submit()), ErrorType);
  }
});
test("projection strips arbitrary body/billing/scope and rejects unbound evidence, premature answer and forged checksum", async () => {
  const f = fixture({ async readQuestion() { return { ...question(), secret: "private", question: { ...question().question, billing: "secret" } } as TradeNewsQuestion; } });
  assert.equal(JSON.stringify(await f.service.read(request(), qid, enterprise)).includes("secret"), false);
  for (const status of ["queued", "running", "refused", "failed"] as const) assert.equal((await fixture({ async readQuestion() { return question(status); } }).service.read(request(), qid, enterprise)).question.answer, null);
  const wrong = { ...question(), question: { ...question().question, citations: [{ ...evidence(), documentId: "cotherdocument0000000001" }] } };
  await assert.rejects(fixture({ async readQuestion() { return wrong; } }).service.read(request(), qid, enterprise), ServiceUnavailableException);
  await assert.rejects(fixture({ async readQuestion() { return { ...question("running"), question: { ...question("running").question, answer: "premature" } }; } }).service.read(request(), qid, enterprise), ServiceUnavailableException);
  const good = await fixture().service.source(request(), qid, enterprise);
  await assert.rejects(fixture({ async source() { return { ...good, original: { ...good.original, checksum: "0".repeat(64) } }; } }).service.source(request(), qid, enterprise), ServiceUnavailableException);
});
test("controller preserves original client guards, no-store/audit metadata, origin rejection and exact base", async () => {
  const f = fixture(); assert.equal(Reflect.getMetadata("path", TradeNewsController), "client/plugins/ai-itrade/trade-news");
  assert.deepEqual(Reflect.getMetadata("__guards__", TradeNewsController), [ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard]);
  for (const name of ["sources", "submit", "list", "read", "source", "export"] as const) {
    const handler = TradeNewsController.prototype[name];
    const descriptor = Reflect.getMetadata(ITRADE_ENTRY_AUDIT, handler);
    assert.equal(descriptor.kind, "enterprise-knowledge");
    assert.equal(descriptor.event, "enterprise-knowledge.news-" + (name === "submit" ? "operate" : name === "export" ? "export" : "view"));
    assert.ok(Reflect.getMetadata("__headers__", handler).some((h: { name: string; value: string }) => h.name === "Cache-Control" && h.value === "private, no-store"));
  }
  const r = request(); r.headers.origin = "https://foreign.example";
  assert.throws(() => f.controller.submit(r, submit()), ForbiddenException); assert.equal(f.calls.length, 0);
  await f.controller.submit(request(), submit()); assert.equal(f.calls.length, 1);
});
