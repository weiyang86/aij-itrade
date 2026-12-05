import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope, ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import type { TradeDraft } from "../trade-documents/types";
import { AnalysisOutputError, parseAnalysisOutput, savedSuggestion } from "./analysis-output";
import { parseReview, parseReviewRevision, parseSubmit } from "./analysis.dto";
import { TRADE_ANALYSIS_V2_PROMPT_VERSION, type AnalysisModelResult, type TradeAnalysisModelPort } from "./model.port";
import type { AnalysisSuggestion, AnalysisSummary } from "./types";
import { TradeAnalysisController } from "./trade-analysis.controller";
import { TradeAnalysisService } from "./trade-analysis.service";

const request = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" }, correlationId: "correlation-1" } as unknown as ClientRequest;
const text = "😀 合同金额 USD 100。发票金额 USD 100。";
const output = (documentType = "contract") => ({ documentType, summary: "文本建议，待人工核实", items: [
  { id: "amount", kind: "observation", title: "金额记录", detail: "核对原文列示金额", quote: "USD 100", occurrence: 2 },
  { id: "shipping", kind: "logistics-check", title: "物流待核实", detail: "请人工核实对应发运资料", quote: "合同金额", occurrence: 1 },
  { id: "gap", kind: "data-gap", title: "资料待核实", detail: "请人工补充对应资料", quote: "发票金额", occurrence: 1 }
] });
const outputV2 = (documentType = "contract") => ({ ...output(documentType), items: output(documentType).items.map((item, index) =>
  ({ ...item, kind: index === 0 ? "business-background" : index === 1 ? "business-value" : item.kind })) });
const submit = (overrides = {}) => ({ enterpriseId: "enterprise-1", expectedRevision: 1, idempotencyKey: "analysis-key-123456", ...overrides });
const review = (overrides = {}) => ({ enterpriseId: "enterprise-1", expectedReviewRevision: 0,
  review: { summary: "人工确认内容", items: outputV2().items.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })) }, ...overrides });
const query = { enterpriseId: "enterprise-1" };
test("empty model suggestions or human items cannot masquerade as a completed analysis", () => {
  assert.throws(() => parseAnalysisOutput(JSON.stringify({ ...output(), items: [] }), text, "contract"), AnalysisOutputError);
  assert.throws(() => parseReview({ ...review(), review: { summary: "empty", items: [] } }), BadRequestException);
});
type Call = { sql: string; values: unknown[] };
type Stored = { id: string; enterpriseId: string; workspaceId: string; recordId: string; sourceRevision: number; requesterMemberId: string;
  idempotencyKey: string; promptVersion: string; runId: string | null; traceId: string | null; suggestion: AnalysisSuggestion | null;
  parseErrorCode: string | null; reviewRevision: number; createdAt: Date; updatedAt: Date };
type ReviewRow = { revision: number; content: unknown; confirmedBy: string; confirmedAt: Date };
function sqlCall(sql: Prisma.Sql | TemplateStringsArray, values: unknown[]): Call { return "sql" in sql ? { sql: sql.sql, values: sql.values } : { sql: sql.join("?"), values }; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }

/** Local SQL/Gate/model doubles verify service decisions, never claim real DB/auth/provider coverage. */
function fixture() {
  let currentRevision = 1;
  const versions = new Map<number, TradeDraft>([[1, { documentType: "contract", text, fields: [{ id: "manual", label: "人工字段", value: "saved", provenance: "manual" }] }]]);
  let stored: Stored | null = null, inTransaction = false;
  let originalStatus: AnalysisSummary["status"] = null, forcedStatus: AnalysisSummary["status"] = null;
  let next: AnalysisModelResult = { runId: "run-1", status: "succeeded", promptVersion: TRADE_ANALYSIS_V2_PROMPT_VERSION, text: JSON.stringify(outputV2()), traceId: "trace-1" };
  let modelWait: Promise<void> | null = null, gateReject: HttpException | null = null, modelReject: HttpException | null = null;
  let auditFails = false, casFails = false, insertFails = false, traceValid = true, hideRecord = false;
  const reviews: ReviewRow[] = [], calls: Call[] = [], gates: { action: string; selection: Parameters<ITradeBusinessAccess["run"]>[2] }[] = [];
  const modelCalls: { kind: string; context: unknown; input: unknown }[] = [];
  const projected = () => stored ? { ...structuredClone(stored), sourceIsCurrent: stored.sourceRevision === currentRevision,
    status: stored.runId ? originalStatus : null, traceValid: traceValid && originalStatus === "succeeded" && stored.traceId !== null } : null;
  const tx = {
    $queryRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = sqlCall(sql, values); calls.push(call);
      if (call.sql.includes("SELECT v.revision")) {
        const selected = typeof call.values[0] === "number" ? call.values[0] : currentRevision;
        return !hideRecord && versions.has(selected) ? [{ revision: selected, currentRevision, draft: structuredClone(versions.get(selected)) }] : [];
      }
      if (call.sql.includes("SELECT id FROM ai_itrade_trade_analysis")) return stored ? [{ id: stored.id }] : [];
      if (call.sql.includes("FROM ai_itrade_trade_analysis_review")) {
        if (call.sql.includes("count(*)")) return [{ total: BigInt(reviews.length) }];
        if (call.sql.includes("AND revision =")) return reviews.filter(row => row.revision === call.values[1]).map(row => structuredClone(row));
        const [, limit, offset] = call.values as [string, number, number];
        return [...reviews].reverse().slice(offset, offset + limit).map(row => structuredClone(row));
      }
      if (call.sql.includes("count(*)")) return [{ total: stored && !hideRecord ? 1n : 0n }];
      if (call.sql.includes("FROM ai_itrade_trade_analysis g")) {
        if (!stored || hideRecord || !call.values.includes(stored.workspaceId) || !call.values.includes(stored.enterpriseId)) return [];
        if (call.sql.includes("g.id =") && !call.values.includes(stored.id)) return [];
        return [projected()];
      }
      throw new Error("Unhandled query: " + call.sql);
    },
    $executeRaw: async (sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
      const call = sqlCall(sql, values); calls.push(call);
      if (call.sql.includes("INSERT INTO ai_itrade_trade_analysis_review")) {
        if (insertFails) throw new ServiceUnavailableException();
        const [, number, content, memberId] = call.values;
        reviews.push({ revision: Number(number), content: JSON.parse(String(content)), confirmedBy: String(memberId), confirmedAt: new Date(1000 * Number(number)) });
      } else if (call.sql.includes("INSERT INTO ai_itrade_trade_analysis")) {
        if (stored) return 0;
        const [id, , enterpriseId, workspaceId, recordId, sourceRevision, requesterMemberId, idempotencyKey, promptVersion] = call.values as [string, string, string, string, string, number, string, string, string];
        stored = { id, enterpriseId, workspaceId, recordId, sourceRevision, requesterMemberId, idempotencyKey, promptVersion,
          runId: null, traceId: null, suggestion: null, parseErrorCode: null, reviewRevision: 0, createdAt: new Date(0), updatedAt: new Date(0) };
      } else if (call.sql.includes("SET ai_run_id")) {
        if (!stored || stored.suggestion || stored.parseErrorCode) return 0;
        const [runId, traceId, suggestion, parseErrorCode] = call.values;
        stored = { ...stored, runId: String(runId), traceId: stored.traceId ?? traceId as string | null,
          suggestion: suggestion ? JSON.parse(String(suggestion)) : null, parseErrorCode: parseErrorCode as string | null };
      } else if (call.sql.includes("SET review_revision")) {
        if (!stored || casFails || stored.reviewRevision !== call.values[6]) return 0;
        stored.reviewRevision = Number(call.values[0]);
      } else if (call.sql.includes("SET trace_id")) {
        if (!stored || stored.traceId) return 0;
        stored.traceId = String(call.values[0]);
      } else throw new Error("Unhandled mutation: " + call.sql);
      return 1;
    }
  };
  const scope: BusinessScope = { tx: tx as unknown as Prisma.TransactionClient, projectId: "project-1", enterpriseId: "enterprise-1", workspaceId: "workspace-1",
    memberId: "member-1", role: "user", recordVisibility: "own-or-assigned", synthetic: false };
  const access: ITradeBusinessAccess = { run: async (_request, action, selection, operation) => {
    gates.push({ action, selection });
    if (gateReject) throw gateReject;
    if (selection.enterpriseId !== scope.enterpriseId) throw new ForbiddenException();
    assert.equal(inTransaction, false); inTransaction = true;
    const before = { stored: structuredClone(stored), reviews: structuredClone(reviews) };
    try { const value = await operation(scope); if (auditFails) throw new ServiceUnavailableException(); return value; }
    catch (error) { stored = before.stored; reviews.splice(0, reviews.length, ...before.reviews); throw error; }
    finally { inTransaction = false; }
  } };
  const invoke = async (kind: string, context: unknown, input: unknown) => {
    assert.equal(inTransaction, false, "model must not wait under a business transaction"); modelCalls.push({ kind, context, input }); await modelWait;
    if (modelReject) throw modelReject;
    originalStatus = forcedStatus ?? next.status; return structuredClone(next);
  };
  const model: TradeAnalysisModelPort = { submit: (context, input) => invoke("submit", context, input), read: (context, runId) => invoke("read", context, runId) };
  return { service: new TradeAnalysisService(access, model), scope, calls, gates, modelCalls, reviews, versions,
    get stored() { return stored; }, get currentRevision() { return currentRevision; },
    setSource(draft: TradeDraft, number = 1) { currentRevision = number; versions.set(number, structuredClone(draft)); },
    setNext(value: Partial<AnalysisModelResult>) { next = { ...next, ...value }; },
    setWait(value: Promise<void>) { modelWait = value; }, deny(value: HttpException | null) { gateReject = value; },
    modelDeny(value: HttpException | null) { modelReject = value; }, auditFail(value = true) { auditFails = value; },
    casFail() { casFails = true; }, insertFail() { insertFails = true; }, invalidTrace() { traceValid = false; },
    forceStatus(value: AnalysisSummary["status"]) { forcedStatus = value; originalStatus = value; }, hide() { hideRecord = true; }
  };
}

test("three supported types, pending-check kinds and exact UTF-16/overlapping quote occurrences", () => {
  for (const documentType of ["contract", "invoice", "packing-list"] as const) {
    const value = parseAnalysisOutput(JSON.stringify(output(documentType)), text, documentType);
    assert.equal(value.items[0].start, text.lastIndexOf("USD 100")); assert.equal(value.items[0].end, text.lastIndexOf("USD 100") + 7);
    assert.deepEqual(value.items.map(item => item.kind), ["observation", "logistics-check", "data-gap"]);
    value.items.forEach(item => assert.equal(text.slice(item.start, item.end), item.quote));
  }
  const base = output();
  const value = parseAnalysisOutput(JSON.stringify({ ...base, items: [{ ...base.items[0], quote: "😀", occurrence: undefined }] }), text, "contract");
  assert.equal(value.items[0].start, 0); assert.equal(value.items[0].end, 2);
  assert.equal(parseAnalysisOutput(JSON.stringify({ ...base, items: [{ ...base.items[0], quote: "aa", occurrence: 2 }] }), "aaa", "contract").items[0].start, 1);
  assert.throws(() => parseAnalysisOutput(JSON.stringify({ ...base, items: [] }), text, "contract"), AnalysisOutputError);
});

test("strict output rejects fabricated/ambiguous evidence, model offsets, extra risk claims, duplicates and bounds", () => {
  const base = output();
  for (const raw of ["null", "[]", "{bad}", "```json\n" + JSON.stringify(base) + "\n```", JSON.stringify(base) + " explanation",
    JSON.stringify({ ...base, documentType: "invoice" }), JSON.stringify({ ...base, summary: "x".repeat(1201) }),
    JSON.stringify({ ...base, risk: "safe" }), JSON.stringify({ ...base, items: Array(7).fill(base.items[0]) }),
    JSON.stringify({ ...base, items: [base.items[0], base.items[0]] }),
    '{"documentType":"contract","summary":"a","summ\\u0061ry":"b","items":[]}'
  ]) assert.throws(() => parseAnalysisOutput(raw, text, "contract"), AnalysisOutputError);
  for (const patch of [{ quote: "fabricated" }, { quote: "" }, { occurrence: undefined }, { occurrence: 0 }, { occurrence: 3 }, { occurrence: "2" },
    { start: 0 }, { end: 7 }, { kind: "risk" }, { kind: ["observation"] }, { kind: { name: "observation" } }, { title: "x".repeat(121) }, { detail: "x".repeat(501) }, { quote: "x".repeat(501) },
    { id: "<script>" }, { id: "x".repeat(129) }, { title: "\0" }]) {
    assert.throws(() => parseAnalysisOutput(JSON.stringify({ ...base, items: [{ ...base.items[0], ...patch }] }), text, "contract"), AnalysisOutputError);
  }
  const saved = parseAnalysisOutput(JSON.stringify(base), text, "contract");
  assert.deepEqual(savedSuggestion(saved, text, "contract"), saved);
  assert.throws(() => savedSuggestion({ ...saved, items: [{ ...saved.items[0], start: 0 }] }, text, "contract"), AnalysisOutputError);
});

test("DTO forbids client source/identity/suggestion/quote and accepts only safe revisions", () => {
  assert.deepEqual(parseSubmit(submit()), submit()); assert.deepEqual(parseReview(review()), review());
  for (const patch of [{ text: "injected" }, { fieldsJson: "[]" }, { workspaceId: "other" }, { memberId: "other" }, { sourceRevision: 1 },
    { expectedRevision: "1" }, { expectedRevision: 0 }, { expectedRevision: 2147483647 }, { idempotencyKey: "short" }]) {
    assert.throws(() => parseSubmit(submit(patch)), BadRequestException);
  }
  for (const patch of [{ expectedReviewRevision: -1 }, { expectedReviewRevision: "0" }, { review: { ...review().review, quote: "tamper" } },
    { review: { ...review().review, items: [{ ...review().review.items[0], quote: "tamper" }] } }]) assert.throws(() => parseReview(review(patch)), BadRequestException);
  for (const value of ["0", "01", "-1", "1.5", "2147483647", 1]) assert.throws(() => parseReviewRevision(value), BadRequestException);
  assert.equal(parseReviewRevision("2"), 2);
});

test("request uses saved manual fields, scoped stable key, no model I/O in transaction, original Run on retry", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit());
  assert.equal(first.analysis.status, "succeeded"); assert.equal(first.analysis.reviewRevision, 0); assert.equal(first.review, null);
  assert.deepEqual(first.source, { revision: 1, draft: f.versions.get(1) });
  const call = f.modelCalls[0];
  assert.deepEqual(call.context, { projectId: "project-1", workspaceId: "workspace-1", memberId: "member-1", correlationId: "correlation-1" });
  const input = call.input as { idempotencyKey: string; input: unknown };
  assert.match(input.idempotencyKey, /^[a-f0-9]{64}$/);
  assert.deepEqual(input.input, { documentType: "contract", text, fieldsJson: JSON.stringify(f.versions.get(1)!.fields) });
  const again = await f.service.submit(request, "record-1", submit()); assert.equal(again.analysis.id, first.analysis.id);
  assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read"]);
  assert.deepEqual(f.gates.map(gate => gate.selection.event), ["trade-document.analysis-request", "trade-document.analysis-settle", "trade-document.analysis-request", "trade-document.analysis-settle"]);
  assert.ok(f.calls.filter(call => call.sql.includes("FROM ai_itrade_trade_analysis g")).every(call => call.sql.includes("r.kind = 'trade-document'")
    && call.sql.includes("r.synthetic") && call.sql.includes("r.status = 'active'") && call.sql.includes("r.owner_member_id") && call.sql.includes("ai_itrade_record_assignment")
    && call.sql.includes("ar.agent_code = 'itrade-trade-analysis-v1'") && call.sql.includes("t.job_id = ar.job_id")));
});

test("saved type, empty source and exact UTF-8/UTF-16/total limits reject before model or insert", async () => {
  const cases: TradeDraft[] = [
    { documentType: "invalid" as TradeDraft["documentType"], text, fields: [] }, { documentType: "contract", text: " ", fields: [] },
    { documentType: "contract", text: "x".repeat(60001), fields: [] }, { documentType: "contract", text: "中".repeat(60001), fields: [] },
    { documentType: "contract", text, fields: [{ id: "m", label: "L", value: "中".repeat(1400), provenance: "manual" }] },
    { documentType: "contract", text: "\ud800", fields: [] }
  ];
  for (const draft of cases) {
    const f = fixture(); f.setSource(draft); await assert.rejects(f.service.submit(request, "record-1", submit()), String(draft.documentType) === "invalid" ? ServiceUnavailableException : BadRequestException);
    assert.equal(f.modelCalls.length, 0); assert.equal(f.stored, null);
  }
  for (const documentType of ["contract", "packing-list", "invoice", "customs", "other"] as const) {
    const f = fixture(); f.setSource({ documentType, text: "x".repeat(6000), fields: [] });
    f.setNext({ text: JSON.stringify({ ...outputV2(documentType), items: outputV2(documentType).items.map(item => ({ ...item, quote: "x", occurrence: 1 })) }) });
    assert.equal((await f.service.submit(request, "record-1", submit())).analysis.parseErrorCode, null);
  }
  const fields = [{ id: "m", label: "L", value: "", provenance: "manual" as const }];
  fields[0].value = "x".repeat(4000 - JSON.stringify(fields).length);
  assert.equal(JSON.stringify(fields).length, 4000);
  const at = fixture(); at.setSource({ documentType: "contract", text: "中".repeat(59999) + "x", fields });
  at.setNext({ text: JSON.stringify({ ...output(), items: [{ ...output().items[0], quote: "x", occurrence: 1 }] }) });
  await at.service.submit(request, "record-1", submit());
  const over = fixture(); over.setSource({ documentType: "contract", text: "中".repeat(60000) + "x", fields });
  await assert.rejects(over.service.submit(request, "record-1", submit()), BadRequestException);
  fields[0].value += "x"; const fieldOver = fixture(); fieldOver.setSource({ documentType: "contract", text, fields });
  await assert.rejects(fieldOver.service.submit(request, "record-1", submit()), BadRequestException);
});

test("historical saved source is selectable; key cannot rebind and unavailable revision never admits work", async () => {
  const f = fixture(); f.setSource({ documentType: "invoice", text: "new current", fields: [] }, 2);
  const first = await f.service.submit(request, "record-1", submit());
  assert.equal(first.source.draft.text, text); assert.equal(first.analysis.sourceIsCurrent, false);
  await assert.rejects(f.service.submit(request, "record-1", submit({ expectedRevision: 2 })), ConflictException);
  await assert.rejects(f.service.submit(request, "record-1", submit({ expectedRevision: 3 })), NotFoundException);
  assert.equal(f.modelCalls.length, 1);
  const keys = new Set<string>();
  for (const memberId of ["member-1", "member-2"]) {
    const isolated = fixture(); isolated.scope.memberId = memberId;
    await isolated.service.submit(request, "record-1", submit()); keys.add((isolated.modelCalls[0].input as { idempotencyKey: string }).idempotencyKey);
  }
  assert.equal(keys.size, 2);
});

test("late output remains attached to original source and can be confirmed without changing current document", async () => {
  const f = fixture(), wait = deferred<void>(); f.setWait(wait.promise);
  const pending = f.service.submit(request, "record-1", submit()); await new Promise(resolve => setImmediate(resolve));
  f.setSource({ documentType: "invoice", text: "new human source", fields: [] }, 2); wait.resolve();
  const first = await pending; assert.equal(first.analysis.sourceIsCurrent, false); assert.equal(first.source.revision, 1);
  const result = await f.service.review(request, "record-1", first.analysis.id, review());
  assert.equal(result.review?.revision, 1); assert.equal(result.source.draft.text, text); assert.equal(f.currentRevision, 2);
  assert.equal(f.versions.get(2)?.text, "new human source");
  assert.ok(f.calls.filter(call => /INSERT|UPDATE/.test(call.sql)).every(call => !call.sql.includes("UPDATE ai_itrade_trade_document") && !call.sql.includes("INSERT INTO ai_itrade_trade_document")));
});

test("all public operations use original gate selection; view/list never execute model and cross enterprise denies", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit()), id = first.analysis.id;
  assert.equal((await f.service.list(request, "record-1", { ...query, page: "1", pageSize: "1" })).total, 1);
  await f.service.detail(request, "record-1", id, query); await f.service.review(request, "record-1", id, review());
  await f.service.reviews(request, "record-1", id, query); await f.service.reviewVersionRead(request, "record-1", id, "1", query);
  assert.equal(f.modelCalls.length, 1);
  assert.ok(f.gates.every(gate => gate.selection.kind === "trade-document" && gate.selection.recordId === "record-1"));
  for (const gate of f.gates) assert.equal(gate.action, /analysis-(list|read|reviews|review-read)$/.test(gate.selection.event) ? "view" : "operate");
  for (const action of [() => f.service.list(request, "record-1", { enterpriseId: "foreign" }),
    () => f.service.detail(request, "record-1", id, { enterpriseId: "foreign" }),
    () => f.service.refresh(request, "record-1", id, { enterpriseId: "foreign" }),
    () => f.service.review(request, "record-1", id, review({ enterpriseId: "foreign" })),
    () => f.service.reviews(request, "record-1", id, { enterpriseId: "foreign" }),
    () => f.service.reviewVersionRead(request, "record-1", id, "1", { enterpriseId: "foreign" })]) await assert.rejects(action(), ForbiddenException);
  await assert.rejects(f.service.list(request, "record-1", { ...query, pageSize: "101" }), BadRequestException);
});

test("request/settle reauthorize; requester-only refresh and context/source mutation fail closed", async () => {
  for (const error of [new UnauthorizedException(), new ForbiddenException(), new NotFoundException()]) {
    const f = fixture(); f.deny(error); await assert.rejects(f.service.submit(request, "record-1", submit()), e => e === error); assert.equal(f.modelCalls.length, 0);
  }
  for (const revoke of ["gate", "member", "source"] as const) {
    const f = fixture(), wait = deferred<void>(); f.setWait(wait.promise);
    const pending = f.service.submit(request, "record-1", submit()); await new Promise(resolve => setImmediate(resolve));
    if (revoke === "gate") f.deny(new ForbiddenException());
    else if (revoke === "member") f.scope.memberId = "other";
    else f.versions.set(1, { ...f.versions.get(1)!, fields: [] });
    wait.resolve(); await assert.rejects(pending, revoke === "gate" ? ForbiddenException : ConflictException);
    assert.equal(f.stored?.suggestion, null); assert.equal(f.stored?.runId, null);
  }
  const f = fixture(), first = await f.service.submit(request, "record-1", submit()); f.scope.memberId = "assigned-other";
  assert.equal((await f.service.detail(request, "record-1", first.analysis.id, query)).analysis.requestedByCurrentMember, false);
  await assert.rejects(f.service.refresh(request, "record-1", first.analysis.id, query), ForbiddenException); assert.equal(f.modelCalls.length, 1);
});

test("failed/unknown original Runs remain readable and refresh only reads their existing ID", async () => {
  for (const status of ["failed", "unknown"] as const) {
    const f = fixture(); f.setNext({ status: "failed", text: undefined }); f.forceStatus(status);
    const first = await f.service.submit(request, "record-1", submit()); assert.equal(first.analysis.status, status); assert.equal(first.suggestion, null);
    const again = await f.service.refresh(request, "record-1", first.analysis.id, query); assert.equal(again.analysis.status, status);
    assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read"]); assert.equal(f.modelCalls[1].input, "run-1");
    await assert.rejects(f.service.review(request, "record-1", first.analysis.id, review()), ConflictException);
  }
});

test("queued/running progression and late original Trace never admit a second Run or replace output", async () => {
  const f = fixture(); f.setNext({ status: "queued", text: undefined, traceId: undefined });
  const first = await f.service.submit(request, "record-1", submit()), id = first.analysis.id;
  assert.equal(first.analysis.status, "queued"); assert.equal(first.suggestion, null);
  f.setNext({ status: "running" }); assert.equal((await f.service.refresh(request, "record-1", id, query)).analysis.status, "running");
  f.setNext({ status: "succeeded", text: JSON.stringify(outputV2()) });
  const succeeded = await f.service.refresh(request, "record-1", id, query); assert.ok(succeeded.suggestion); assert.equal(succeeded.traceId, undefined);
  await assert.rejects(f.service.review(request, "record-1", id, review()), ConflictException);
  f.setNext({ traceId: "trace-1", text: JSON.stringify({ ...outputV2(), summary: "must not overwrite saved output" }) });
  const traced = await f.service.refresh(request, "record-1", id, query); assert.equal(traced.traceId, "trace-1"); assert.deepEqual(traced.suggestion, succeeded.suggestion);
  assert.equal((await f.service.review(request, "record-1", id, review())).review?.revision, 1);
  assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read", "read", "read"]);
});

test("malformed successful model result is parse failure, not a fabricated failed Run or human review", async () => {
  const f = fixture(); f.setNext({ text: "not JSON" });
  const first = await f.service.submit(request, "record-1", submit());
  assert.equal(first.analysis.status, "succeeded"); assert.equal(first.analysis.parseErrorCode, "ANALYSIS_OUTPUT_INVALID"); assert.equal(first.suggestion, null);
  await assert.rejects(f.service.review(request, "record-1", first.analysis.id, review()), ConflictException);
  f.setNext({ text: JSON.stringify(outputV2()) });
  assert.equal((await f.service.refresh(request, "record-1", first.analysis.id, query)).analysis.parseErrorCode, "ANALYSIS_OUTPUT_INVALID");
  assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read"]);
});

test("human versions append with CAS, keep suggestion/evidence immutable, paginate and read exact history", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit()), id = first.analysis.id;
  const one = await f.service.review(request, "record-1", id, review());
  assert.equal(one.review?.revision, 1); assert.equal(one.review?.confirmedBy, "member-1"); assert.equal(one.review?.confirmedAt, new Date(1000).toISOString());
  await assert.rejects(f.service.review(request, "record-1", id, review()), ConflictException);
  const two = await f.service.review(request, "record-1", id, review({ expectedReviewRevision: 1, review: { ...review().review, summary: "second human version" } }));
  assert.equal(two.analysis.reviewRevision, 2); assert.equal(two.review?.summary, "second human version");
  assert.deepEqual(two.suggestion, first.suggestion); assert.equal(two.source.revision, 1);
  const page = await f.service.reviews(request, "record-1", id, { ...query, page: "2", pageSize: "1" });
  assert.equal(page.total, 2); assert.equal(page.items[0].revision, 1);
  assert.equal((await f.service.reviewVersionRead(request, "record-1", id, "1", query)).summary, "人工确认内容");
  await assert.rejects(f.service.reviewVersionRead(request, "record-1", id, "3", query), NotFoundException);
  assert.equal((await f.service.refresh(request, "record-1", id, query)).review?.revision, 2);
  assert.equal(f.currentRevision, 1);
});

test("human review cannot add/drop/retype IDs or change saved evidence; CAS failure appends nothing", async () => {
  for (const items of [[], review().review.items.slice(1), review().review.items.map((item, index) => index ? item : { ...item, id: "foreign" }),
    review().review.items.map((item, index) => index ? item : { ...item, kind: "data-gap" }),
    review().review.items.map((item, index) => index ? item : { ...item, quote: "tamper" })]) {
    const f = fixture(), first = await f.service.submit(request, "record-1", submit());
    await assert.rejects(f.service.review(request, "record-1", first.analysis.id, review({ review: { summary: "human", items } })), BadRequestException);
    assert.equal(f.stored?.reviewRevision, 0); assert.equal(f.reviews.length, 0);
  }
  const f = fixture(), first = await f.service.submit(request, "record-1", submit()); f.casFail();
  await assert.rejects(f.service.review(request, "record-1", first.analysis.id, review()), ConflictException); assert.equal(f.reviews.length, 0);
});

test("trusted report projection uses same transaction and exact saved human version; denies invalid original Trace/scope/source", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit()), id = first.analysis.id;
  await assert.rejects(f.service.readConfirmedInScope(f.scope, "record-1", id, 1), ConflictException);
  await f.service.review(request, "record-1", id, review());
  await f.service.review(request, "record-1", id, review({ expectedReviewRevision: 1, review: { ...review().review, summary: "second" } }));
  const gates = f.gates.length;
  const projection = await f.service.readConfirmedInScope(f.scope, "record-1", id, 1);
  assert.equal(f.gates.length, gates, "caller owns surrounding transaction and gate");
  assert.equal(projection.review.revision, 1); assert.equal(projection.review.summary, "人工确认内容"); assert.equal(projection.sourceRevision, 1);
  assert.equal(projection.runId, "run-1"); assert.equal(projection.traceId, "trace-1"); assert.deepEqual(projection.suggestion, first.suggestion);
  assert.deepEqual(Object.keys(projection).sort(), ["id", "sourceRevision", "runId", "traceId", "promptVersion", "source", "suggestion", "review"].sort());
  await assert.rejects(f.service.readConfirmedInScope(f.scope, "record-1", id, 0), BadRequestException);
  await assert.rejects(f.service.readConfirmedInScope({ ...f.scope, workspaceId: "other" }, "record-1", id, 1), NotFoundException);
  f.invalidTrace(); await assert.rejects(f.service.readConfirmedInScope(f.scope, "record-1", id, 1), ConflictException);
  f.hide(); await assert.rejects(f.service.readConfirmedInScope(f.scope, "record-1", id, 1), NotFoundException);
});

test("corrupted stored offsets or human identities never become a trusted report snapshot", async () => {
  const f = fixture(), first = await f.service.submit(request, "record-1", submit()), id = first.analysis.id;
  await f.service.review(request, "record-1", id, review());
  f.stored!.suggestion!.items[0].start = 0;
  await assert.rejects(f.service.readConfirmedInScope(f.scope, "record-1", id, 1), ServiceUnavailableException);
  f.stored!.suggestion = first.suggestion;
  f.reviews[0].content = { summary: "forged", items: [] };
  await assert.rejects(f.service.readConfirmedInScope(f.scope, "record-1", id, 1), ServiceUnavailableException);
});

test("audit or append failure rolls back admission/review head and history; settle retry preserves original key", async () => {
  const f = fixture(); f.auditFail(); await assert.rejects(f.service.submit(request, "record-1", submit()), ServiceUnavailableException);
  assert.equal(f.stored, null); assert.equal(f.modelCalls.length, 0);
  f.auditFail(false); const first = await f.service.submit(request, "record-1", submit()); f.auditFail();
  await assert.rejects(f.service.review(request, "record-1", first.analysis.id, review()), ServiceUnavailableException);
  assert.equal((f.stored as Stored | null)?.reviewRevision, 0); assert.equal(f.reviews.length, 0);
  f.auditFail(false); f.insertFail(); await assert.rejects(f.service.review(request, "record-1", first.analysis.id, review()), ServiceUnavailableException);
  assert.equal((f.stored as Stored | null)?.reviewRevision, 0); assert.equal(f.reviews.length, 0);
  const settle = fixture(), wait = deferred<void>(); settle.setWait(wait.promise);
  const pending = settle.service.submit(request, "record-1", submit()); await new Promise(resolve => setImmediate(resolve)); settle.auditFail(); wait.resolve();
  await assert.rejects(pending, ServiceUnavailableException); assert.equal(settle.stored?.runId, null); assert.equal(settle.stored?.suggestion, null);
  settle.auditFail(false); await settle.service.submit(request, "record-1", submit());
  assert.equal((settle.modelCalls[0].input as { idempotencyKey: string }).idempotencyKey, (settle.modelCalls[1].input as { idempotencyKey: string }).idempotencyKey);
});

test("model prompt/Run mismatch and safe model rejection do not materialize unrelated results", async () => {
  const prompt = fixture(); prompt.setNext({ promptVersion: "wrong" }); await assert.rejects(prompt.service.submit(request, "record-1", submit()), ServiceUnavailableException);
  assert.equal(prompt.stored?.suggestion, null);
  const changed = fixture(), first = await changed.service.submit(request, "record-1", submit()); changed.setNext({ runId: "other-run" });
  await assert.rejects(changed.service.refresh(request, "record-1", first.analysis.id, query), ServiceUnavailableException);
  for (const status of [401, 403, 404, 409, 410, 429, 500]) {
    const f = fixture(); f.modelDeny(new HttpException("provider secret", status));
    await assert.rejects(f.service.submit(request, "record-1", submit()), (error: unknown) => {
      assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), status === 500 ? 503 : status);
      assert.ok(!JSON.stringify(error.getResponse()).includes("provider secret")); return true;
    });
  }
});

test("controller declares original guards/audit/private routes and rejects cross-origin writes", async () => {
  const f = fixture(), controller = new TradeAnalysisController(f.service, new ConfigService({ webUrl: "http://localhost:3655" }));
  const foreign = { headers: { origin: "https://foreign", "sec-fetch-site": "cross-site" } } as unknown as ClientRequest;
  assert.throws(() => controller.submit(foreign, "record-1", submit()), ForbiddenException);
  assert.throws(() => controller.refresh(foreign, "record-1", "analysis-1", query), ForbiddenException);
  assert.throws(() => controller.review(foreign, "record-1", "analysis-1", review()), ForbiddenException);
  assert.equal(f.modelCalls.length, 0);
  assert.equal(Reflect.getMetadata("path", TradeAnalysisController), "client/plugins/ai-itrade/trade-documents/:id/analyses");
  for (const name of ["submit", "list", "detail", "refresh", "review", "reviews", "reviewVersion"] as const) {
    const headers = Reflect.getMetadata("__headers__", controller[name]) as { name: string; value: string }[];
    assert.ok(headers.some(header => header.name === "Cache-Control" && header.value === "private, no-store"));
  }
  const first = await controller.submit(request, "record-1", submit()); assert.equal(first.analysis.status, "succeeded");
});
