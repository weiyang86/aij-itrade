import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope, ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import type { TradeDocumentDto, TradeDraft } from "../trade-documents/types";
import type { TradeDocumentWriter } from "./documents.port";
import { TRADE_RECOGNITION_V2_PROMPT_VERSION, type TradeModelPort, type TradeModelResult } from "./model.port";
import { parseReview, parseSubmit } from "./recognition.dto";
import { parseRecognitionOutput, RecognitionOutputError } from "./recognition-output";
import { TradeRecognitionController } from "./trade-recognition.controller";
import { TradeRecognitionService } from "./trade-recognition.service";

const request = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" }, correlationId: "correlation-1" } as unknown as ClientRequest;
const text = "😀 合同金额 USD 100。发票金额 USD 100。";
const output = (documentType = "contract") => ({ documentType, summary: "贸易文本摘要", fields: [{ id: "amount", label: "金额", value: "USD 100", quote: "USD 100", occurrence: 2 }] });
const submit = (overrides = {}) => ({ enterpriseId: "enterprise-1", expectedRevision: 1, idempotencyKey: "recognition-key-12345", ...overrides });
const review = (overrides = {}) => ({ enterpriseId: "enterprise-1", expectedRevision: 1, review: { documentType: "contract", summary: "人工摘要", fields: [{ id: "amount", label: "人工金额", value: "USD 101" }] }, ...overrides });
type Call = { sql: string; values: unknown[] };
function sqlCall(sql: Prisma.Sql | TemplateStringsArray, values: unknown[]): Call { return "sql" in sql ? { sql: sql.sql, values: sql.values } : { sql: sql.join("?"), values }; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }

/** In-memory SQL/access/model doubles only: no original auth/Prisma transaction/provider is impersonated as verified. */
function fixture() {
  let document: TradeDocumentDto = { id: "record-1", enterpriseId: "enterprise-1", ownerMemberId: "member-1", revision: 1, sourceMode: "text", file: null,
    draft: { documentType: "contract", text, fields: [] }, step: 2, synthetic: false, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() };
  const versions = new Map<number, TradeDraft>([[1, structuredClone(document.draft)]]);
  let stored: Record<string, unknown> | null = null, run: TradeModelResult | null = null, inTransaction = false;
  let next: TradeModelResult = { runId: "run-1", status: "succeeded", promptVersion: TRADE_RECOGNITION_V2_PROMPT_VERSION, text: JSON.stringify(output()), traceId: "trace-1" };
  let modelWait: Promise<void> | null = null, gateReject: HttpException | null = null, auditFails = false, modelFailure: unknown;
  const calls: Call[] = [], gates: { action: string; selection: Parameters<ITradeBusinessAccess["run"]>[2] }[] = [];
  const modelCalls: { kind: string; input: unknown }[] = [], appendCalls: unknown[] = [];
  const projected = () => stored ? { ...stored, sourceIsCurrent: stored.sourceRevision === document.revision, status: stored.runId ? run?.status ?? null : null } : null;
  const tx = {
    $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = sqlCall(sql, values); calls.push(call);
      if (call.sql.includes("SELECT v.revision")) {
        const rev = typeof call.values[0] === "number" ? call.values[0] : document.revision;
        return versions.has(rev) ? [{ revision: rev, currentRevision: document.revision, draft: structuredClone(versions.get(rev)), step: document.step }] : [];
      }
      if (call.sql.includes("SELECT id FROM ai_itrade_trade_recognition")) return stored ? [{ id: stored.id }] : [];
      if (call.sql.includes("count(*)")) return [{ total: stored ? 1n : 0n }];
      return stored ? [projected()] : [];
    },
    $executeRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = sqlCall(sql, values); calls.push(call);
      if (call.sql.includes("INSERT INTO ai_itrade_trade_recognition")) {
        if (stored) return 0;
        const [id, , enterpriseId, workspaceId, recordId, sourceRevision, requesterMemberId, idempotencyKey, promptVersion] = call.values;
        stored = { id, enterpriseId, workspaceId, recordId, sourceRevision, requesterMemberId, idempotencyKey, promptVersion,
          runId: null, traceId: null, suggestion: null, parseErrorCode: null, review: null, reviewedRevision: null, reviewerMemberId: null, createdAt: new Date(0), updatedAt: new Date(0) };
      } else if (call.sql.includes("SET ai_run_id")) {
        if (!stored || stored.suggestion || stored.parseErrorCode) return 0;
        const [runId, traceId, suggestion, parseErrorCode] = call.values;
        stored = { ...stored, runId, traceId: stored.traceId ?? traceId,
          suggestion: suggestion ? JSON.parse(String(suggestion)) : null, parseErrorCode };
      } else if (call.sql.includes("SET review =")) {
        if (!stored || stored.reviewedRevision !== null) return 0;
        stored = { ...stored, review: JSON.parse(String(call.values[0])), reviewedRevision: call.values[1], reviewerMemberId: call.values[2] };
      }
      return 1;
    }
  };
  const scope: BusinessScope = { tx: tx as unknown as Prisma.TransactionClient, projectId: "project-1", enterpriseId: "enterprise-1", workspaceId: "workspace-1", memberId: "member-1", role: "user", recordVisibility: "own-or-assigned", synthetic: false };
  const access: ITradeBusinessAccess = { run: async (_request, action, selection, operation) => {
    gates.push({ action, selection });
    if (gateReject) throw gateReject;
    if (selection.enterpriseId !== scope.enterpriseId) throw new ForbiddenException();
    assert.equal(inTransaction, false, "no nested access transactions"); inTransaction = true;
    const before = { document: structuredClone(document), stored: structuredClone(stored), versions: structuredClone(versions) };
    try {
      const result = await operation(scope);
      if (auditFails) throw new ServiceUnavailableException();
      return result;
    } catch (error) { document = before.document; stored = before.stored; versions.clear(); before.versions.forEach((v, k) => versions.set(k, v)); throw error; }
    finally { inTransaction = false; }
  } };
  const model: TradeModelPort = {
    submit: async (context, input) => { assert.equal(inTransaction, false); modelCalls.push({ kind: "submit", input: { context, input } }); await modelWait; if (modelFailure) throw modelFailure; run = structuredClone(next); return structuredClone(next); },
    read: async (context, runId) => { assert.equal(inTransaction, false); modelCalls.push({ kind: "read", input: { context, runId } }); await modelWait; if (modelFailure) throw modelFailure; run = structuredClone(next); return structuredClone(next); }
  };
  const writer: TradeDocumentWriter = { appendReviewedVersion: async (received, id, input) => {
    assert.equal(inTransaction, true); assert.equal(received, scope); assert.equal(id, document.id); appendCalls.push(input);
    if (input.expectedRevision !== document.revision) throw new ConflictException();
    document = { ...document, draft: structuredClone(input.draft), revision: document.revision + 1 };
    versions.set(document.revision, structuredClone(input.draft)); return document;
  } };
  return { service: new TradeRecognitionService(access, model, writer), scope, gates, calls, modelCalls, appendCalls,
    get document() { return document; }, get stored() { return stored; },
    setNext(value: Partial<TradeModelResult>) { next = { ...next, ...value }; },
    setWait(value: Promise<void>) { modelWait = value; },
    failModel(error: unknown) { modelFailure = error; },
    deny(error: HttpException | null) { gateReject = error; }, auditFail(value = true) { auditFails = value; },
    setSource(draft: TradeDraft, rev = document.revision) { document = { ...document, revision: rev, draft }; versions.set(rev, structuredClone(draft)); }
  };
}

test("three synthetic document types use exact saved quote and server UTF-16 offsets", () => {
  for (const documentType of ["contract", "invoice", "packing-list"] as const) {
    const result = parseRecognitionOutput(JSON.stringify(output(documentType)), text, documentType);
    assert.equal(result.fields[0].start, text.lastIndexOf("USD 100")); assert.equal(result.fields[0].end, text.lastIndexOf("USD 100") + 7);
    assert.equal(result.fields[0].occurrence, 2); assert.equal(text.slice(result.fields[0].start, result.fields[0].end), result.fields[0].quote);
  }
  const single = { ...output(), fields: [{ id: "one", label: "原文", value: "合同", quote: "😀 合同" }] };
  assert.equal(parseRecognitionOutput(JSON.stringify(single), text, "contract").fields[0].end, 5);
});
test("long Chinese saved source preserves repeated quote occurrence and final UTF16 positions without truncation", async () => {
  const quote = "货值一百元", content = quote + "😀" + "中".repeat(59986) + quote + "尾字";
  assert.equal(content.length, 60_000);
  const state = fixture(); state.setSource({ documentType: "contract", text: content, fields: [] });
  state.setNext({ text: JSON.stringify({ documentType: "contract", summary: "合成资料", fields: [{ id: "amount", label: "货值", value: "一百元", quote, occurrence: 2 }] }) });
  const result = await state.service.submit(request, "record-1", submit());
  const call = state.modelCalls[0].input as { input: { input: { text: string } } };
  assert.equal(call.input.input.text, content);
  assert.equal(result.suggestion?.fields[0].start, content.lastIndexOf(quote));
  assert.equal(result.suggestion?.fields[0].quote, quote);
  const over = fixture(); over.setSource({ documentType: "contract", text: content + "中", fields: [] });
  await assert.rejects(over.service.submit(request, "record-1", submit()), BadRequestException);
  assert.equal(over.modelCalls.length, 0);
});

test("strict parser rejects unknown keys, duplicate keys, code fences, non-JSON, unsupported types and missing/ambiguous evidence", () => {
  const base = output();
  for (const raw of ["```json\n" + JSON.stringify(base) + "\n```", JSON.stringify(base) + " explanation", "null", "[]", "{bad}",
    JSON.stringify({ ...base, extra: 1 }), JSON.stringify({ ...base, documentType: "customs" }), JSON.stringify({ ...base, documentType: "invoice" }),
    JSON.stringify({ ...base, summary: "x".repeat(2001) }), JSON.stringify({ ...base, fields: [] }),
    JSON.stringify({ ...base, fields: Array.from({ length: 17 }, () => base.fields[0]) }),
    JSON.stringify({ ...base, fields: [base.fields[0], base.fields[0]] }),
    '{"documentType":"invoice","documentType":"contract","summary":"ok","fields":[]}'
  ]) assert.throws(() => parseRecognitionOutput(raw, text, "contract"), RecognitionOutputError);
  for (const patch of [{ quote: "not in original" }, { occurrence: undefined }, { occurrence: 0 }, { occurrence: 3 }, { occurrence: "2" }, { start: 0 }, { end: 7 }, { quote: "" }, { value: "x".repeat(4001) }, { label: "x".repeat(81) }, { id: "<script>" }]) {
    assert.throws(() => parseRecognitionOutput(JSON.stringify({ ...base, fields: [{ ...base.fields[0], ...patch }] }), text, "contract"), RecognitionOutputError);
  }
});

test("DTO accepts no client source, identity, offsets or permissions and bounds review", () => {
  assert.deepEqual(parseSubmit(submit()), submit()); assert.deepEqual(parseReview(review()), review());
  for (const patch of [{ text: "attacker source" }, { workspaceId: "other" }, { memberId: "other" }, { expectedRevision: "1" }, { expectedRevision: 0 }, { expectedRevision: 2147483647 }, { idempotencyKey: "short" }]) assert.throws(() => parseSubmit(submit(patch)), BadRequestException);
  assert.throws(() => parseReview(review({ review: { ...review().review, quote: "injected" } })), BadRequestException);
});

test("submit reads saved version, commits short admission before model I/O, scopes key and uses original run on retry", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit());
  assert.equal(first.recognition.status, "succeeded"); assert.equal(first.suggestion?.fields[0].quote, "USD 100");
  const call = f.modelCalls[0].input as { context: Record<string, unknown>; input: { idempotencyKey: string; input: unknown } };
  assert.deepEqual(call.context, { projectId: "project-1", workspaceId: "workspace-1", memberId: "member-1", correlationId: "correlation-1" });
  assert.deepEqual(call.input.input, { documentType: "contract", text }); assert.match(call.input.idempotencyKey, /^[a-f0-9]{64}$/);
  const again = await f.service.submit(request, "record-1", submit());
  assert.equal(again.recognition.id, first.recognition.id); assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read"]);
  assert.deepEqual(f.gates.map(gate => gate.selection.event), ["trade-document.recognition-request", "trade-document.recognition-settle", "trade-document.recognition-request", "trade-document.recognition-settle"]);
  assert.ok(f.calls.some(call => call.sql.includes("ai_itrade_trade_document_version")));
  assert.ok(f.calls.filter(call => call.sql.includes("FROM ai_itrade_trade_recognition g")).every(call => call.sql.includes("ai_itrade_record_assignment") && call.sql.includes("r.owner_member_id") && call.sql.includes("ar.status")));
  assert.equal(f.appendCalls.length, 0, "suggestion never writes a document version");
});

test("frozen context/budget adapter codes preserve status, redact arbitrary bodies and keep an unbound request recoverable", async () => {
  for (const [code, expected, status] of [["MODEL_CONTEXT_LIMIT", "TRADE_RECOGNITION_CONTEXT_LIMIT", 400],
    ["MODEL_BUDGET_EXHAUSTED", "TRADE_RECOGNITION_LIMIT_REACHED", 429], ["MODEL_REQUEST_LIMIT_REACHED", "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED", 429], ["MODEL_BUDGET_EXHAUSTED", "TRADE_RECOGNITION_LIMIT_REACHED", 402]] as const) {
    const f = fixture(); f.failModel(new HttpException({ code, message: "private provider body", credential: "must not leave owner" }, status));
    await assert.rejects(f.service.submit(request, "record-1", submit()), error => {
      assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), status); assert.deepEqual(error.getResponse(), { code: expected }); return true;
    });
    assert.equal(f.stored?.runId, null); assert.equal(f.stored?.suggestion, null); assert.equal(f.stored?.parseErrorCode, null);
    const page = await f.service.list(request, "record-1", { enterpriseId: "enterprise-1" });
    assert.equal(page.total, 1); assert.equal(page.items[0].status, null);
    const id = page.items[0].id;
    await f.service.detail(request, "record-1", id, { enterpriseId: "enterprise-1" });
    assert.equal(f.modelCalls.length, 1, "list/detail cannot retry model admission");
    const original = structuredClone(f.stored);
    f.failModel(null); const restored = await f.service.refresh(request, "record-1", id, { enterpriseId: "enterprise-1" });
    assert.equal(restored.recognition.id, id); assert.equal(restored.recognition.runId, "run-1");
    assert.equal(f.stored?.idempotencyKey, original?.idempotencyKey);
    const keys = f.modelCalls.map(call => (call.input as { input: { idempotencyKey: string } }).input.idempotencyKey);
    assert.deepEqual(keys, [original?.idempotencyKey, original?.idempotencyKey]); assert.equal(f.document.revision, 1);
  }
});
test("unapproved/nested/non-HTTP model error codes never cross the recognition boundary", async () => {
  for (const error of [new HttpException({ code: "AI_CONTEXT_CAPACITY_EXCEEDED", message: "private" }, 400),
    new HttpException({ error: { code: "MODEL_CONTEXT_LIMIT" }, message: "private" }, 500),
    Object.assign(new Error("private"), { code: "MODEL_CONTEXT_LIMIT", status: 400 }),
    new HttpException({ code: "ARBITRARY_PROVIDER_CODE", message: "private" }, 503)]) {
    const f = fixture(); f.failModel(error);
    await assert.rejects(f.service.submit(request, "record-1", submit()), rejected => {
      assert.ok(rejected instanceof HttpException); assert.equal(rejected.getStatus(), 503);
      assert.deepEqual(rejected.getResponse(), { code: "TRADE_RECOGNITION_UNAVAILABLE" }); return true;
    });
    assert.equal(f.stored?.runId, null);
  }
});

test("expected revision, reused key/source conflict, empty and unsupported saved source reject before model", async () => {
  const f = fixture(); await assert.rejects(f.service.submit(request, "record-1", submit({ expectedRevision: 2 })), ConflictException); assert.equal(f.modelCalls.length, 0);
  for (const draft of [{ ...f.document.draft, text: " " }, { ...f.document.draft, documentType: "invalid" as TradeDraft["documentType"] }]) {
    const empty = fixture(); empty.setSource(draft); await assert.rejects(empty.service.submit(request, "record-1", submit()), BadRequestException); assert.equal(empty.modelCalls.length, 0);
  }
  await f.service.submit(request, "record-1", submit()); f.setSource({ ...f.document.draft, text: text + "新版本" }, 2);
  await assert.rejects(f.service.submit(request, "record-1", submit({ expectedRevision: 2 })), ConflictException); assert.equal(f.modelCalls.length, 1);
});

test("all three saved types are admitted as saved, and requester/project boundaries change the model idempotency key", async () => {
  const keys: string[] = [];
  for (const [index, documentType] of (["contract", "invoice", "packing-list", "customs", "other"] as const).entries()) {
    const f = fixture(); f.setSource({ ...f.document.draft, documentType }); f.setNext({ text: JSON.stringify(output(documentType)) });
    f.scope.memberId = "member-" + index; f.scope.projectId = "project-" + index;
    const result = await f.service.submit(request, "record-1", submit()); assert.equal(result.suggestion?.documentType, documentType);
    keys.push((f.modelCalls[0].input as { input: { idempotencyKey: string } }).input.idempotencyKey);
  }
  assert.equal(new Set(keys).size, 5);
});

test("history and every review/read/retry carry original enterprise-record gate selection", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit());
  const page = await f.service.list(request, "record-1", { enterpriseId: "enterprise-1" }); assert.equal(page.total, 1); assert.equal(page.items[0].status, "succeeded");
  await f.service.detail(request, "record-1", first.recognition.id, { enterpriseId: "enterprise-1" });
  for (const action of [() => f.service.list(request, "record-1", { enterpriseId: "foreign" }),
    () => f.service.detail(request, "record-1", first.recognition.id, { enterpriseId: "foreign" }),
    () => f.service.refresh(request, "record-1", first.recognition.id, { enterpriseId: "foreign" }),
    () => f.service.review(request, "record-1", first.recognition.id, review({ enterpriseId: "foreign" }))]) await assert.rejects(action(), ForbiddenException);
  assert.ok(f.gates.every(gate => gate.selection.recordId === "record-1" && gate.selection.kind === "trade-document"));
  assert.equal(f.modelCalls.length, 1, "GET history/detail never admit or reconcile a model execution");
});

test("original access rejection at either gate prevents output and does not bypass owner/assignment/session", async () => {
  for (const error of [new UnauthorizedException(), new ForbiddenException(), new NotFoundException()]) {
    const f = fixture(); f.deny(error);
    await assert.rejects(f.service.submit(request, "record-1", submit()), e => e === error); assert.equal(f.modelCalls.length, 0);
  }
  const f = fixture(), wait = deferred<void>(); f.setWait(wait.promise);
  const pending = f.service.submit(request, "record-1", submit());
  await new Promise(resolve => setImmediate(resolve)); f.deny(new ForbiddenException()); wait.resolve();
  await assert.rejects(pending, ForbiddenException); assert.equal(f.stored?.runId, null); assert.equal(f.stored?.suggestion, null);
  assert.equal(f.modelCalls.length, 1, "original run exists even when business settle is denied");
});

test("bad model output is persisted as parse failure while original successful Run status remains true", async () => {
  const f = fixture(); f.setNext({ text: "```json\n{}\n```" });
  const result = await f.service.submit(request, "record-1", submit());
  assert.equal(result.recognition.status, "succeeded"); assert.equal(result.recognition.parseErrorCode, "RECOGNITION_OUTPUT_INVALID"); assert.equal(result.suggestion, null);
  await assert.rejects(f.service.review(request, "record-1", result.recognition.id, review()), ConflictException);
  await f.service.refresh(request, "record-1", result.recognition.id, { enterpriseId: "enterprise-1" });
  assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read"]); assert.equal(f.appendCalls.length, 0);
});

test("review delegates atomic version append to original owner in same scope and never trusts client source text", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit());
  const result = await f.service.review(request, "record-1", first.recognition.id, review());
  assert.equal(result.document.revision, 2); assert.equal(result.recognition.reviewedRevision, 2); assert.equal(result.recognition.sourceIsCurrent, false);
  assert.equal(result.document.draft.text, text); assert.deepEqual(result.document.draft.fields, [{ id: "amount", label: "人工金额", value: "USD 101", provenance: "manual" }]);
  assert.equal(result.suggestion?.fields[0].value, "USD 100"); assert.equal(result.review?.fields[0].value, "USD 101"); assert.equal(result.traceId, "trace-1");
  await assert.rejects(f.service.review(request, "record-1", first.recognition.id, review()), ConflictException);
  const reread = await f.service.detail(request, "record-1", first.recognition.id, { enterpriseId: "enterprise-1" }); assert.equal(reread.review?.summary, "人工摘要");
  const refreshed = await f.service.refresh(request, "record-1", first.recognition.id, { enterpriseId: "enterprise-1" }); assert.equal(refreshed.recognition.reviewedRevision, 2); assert.equal(f.document.revision, 2);
});

test("late model result belongs to old source and cannot overwrite a newer manual document version", async () => {
  const f = fixture(), wait = deferred<void>(); f.setWait(wait.promise);
  const pending = f.service.submit(request, "record-1", submit()); await new Promise(resolve => setImmediate(resolve));
  f.setSource({ ...f.document.draft, text: "人工新版本" }, 2); wait.resolve();
  const result = await pending; assert.equal(result.recognition.sourceIsCurrent, false); assert.equal(f.document.draft.text, "人工新版本");
  await assert.rejects(f.service.review(request, "record-1", result.recognition.id, review({ expectedRevision: 2 })), ConflictException); assert.equal(f.appendCalls.length, 0);
});

test("audit failure returns no suggestion/review and rolls back the same document transaction double", async () => {
  const f = fixture(); f.auditFail(); await assert.rejects(f.service.submit(request, "record-1", submit()), ServiceUnavailableException); assert.equal(f.modelCalls.length, 0); assert.equal(f.stored, null);
  f.auditFail(false); const first = await f.service.submit(request, "record-1", submit()); f.auditFail();
  await assert.rejects(f.service.review(request, "record-1", first.recognition.id, review()), ServiceUnavailableException); assert.equal(f.document.revision, 1);
  assert.equal((f.stored as Record<string, unknown> | null)?.review, null);
});

test("settle audit failure keeps original model consumption but returns no result and retry uses the original key", async () => {
  const f = fixture(), wait = deferred<void>(); f.setWait(wait.promise);
  const pending = f.service.submit(request, "record-1", submit()); await new Promise(resolve => setImmediate(resolve));
  f.auditFail(); wait.resolve(); await assert.rejects(pending, ServiceUnavailableException);
  assert.equal(f.stored?.suggestion, null); assert.equal(f.stored?.runId, null); assert.equal(f.modelCalls.length, 1);
  f.auditFail(false); await f.service.submit(request, "record-1", submit());
  const inputs = f.modelCalls.map(call => (call.input as { input: { idempotencyKey: string } }).input.idempotencyKey);
  assert.equal(inputs[0], inputs[1]); assert.equal(f.stored?.suggestion !== null, true);
});

test("wrong model prompt/run and changed scope reject before materializing a suggestion", async () => {
  const prompt = fixture(); prompt.setNext({ promptVersion: "attacker-prompt" });
  await assert.rejects(prompt.service.submit(request, "record-1", submit()), ServiceUnavailableException); assert.equal(prompt.stored?.suggestion, null);
  const changed = fixture(), first = await changed.service.submit(request, "record-1", submit()); changed.setNext({ runId: "foreign-run" });
  await assert.rejects(changed.service.refresh(request, "record-1", first.recognition.id, { enterpriseId: "enterprise-1" }), ServiceUnavailableException);
  const scope = fixture(), wait = deferred<void>(); scope.setWait(wait.promise);
  const pending = scope.service.submit(request, "record-1", submit()); await new Promise(resolve => setImmediate(resolve)); scope.scope.memberId = "other-member"; wait.resolve();
  await assert.rejects(pending, ConflictException); assert.equal(scope.stored?.suggestion, null);
});

test("controller reuses original same-origin rejection and declares private no-store routes", async () => {
  const f = fixture(), controller = new TradeRecognitionController(f.service, new ConfigService({ webUrl: "http://localhost:3655" }));
  assert.throws(() => controller.submit({ headers: { origin: "https://foreign" } } as unknown as ClientRequest, "record-1", submit()), ForbiddenException);
  assert.equal(f.modelCalls.length, 0);
  assert.equal(Reflect.getMetadata("path", TradeRecognitionController), "client/plugins/ai-itrade/trade-documents/:id/recognitions");
  const result = await controller.submit(request, "record-1", submit()); assert.equal(result.recognition.status, "succeeded");
});
