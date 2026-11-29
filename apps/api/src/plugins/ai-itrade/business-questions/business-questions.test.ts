import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ServerResponse } from "node:http";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { BusinessQuestionsController } from "./business-questions.controller";
import { CreateQuestionDto, QuestionListDto, questionInput } from "./business-questions.dto";
import { BusinessQuestionsService } from "./business-questions.service";
import { QUESTION_PROMPT_VERSION, type BusinessScope, type QuestionBusinessAccessPort, type QuestionModelInput, type QuestionModelPort, type QuestionModelResult, type QuestionSnapshotPort } from "./ports";
import { questionAnswer, questionModelProjection, questionSnapshot } from "./question-validation";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import { QUESTIONS, QUESTION_IDS, type QuestionId, type QuestionSnapshot } from "./types";

const req = { headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" }, correlationId: "cid-safe" } as unknown as ClientRequest;
const query = { enterpriseId: "enterprise-A" };
const create = (questionId: QuestionId = "q2", requestKey = "request-key-0001") => ({ ...query, questionId, requestKey });
function snapshot(questionId: QuestionId = "q2", empty = false): QuestionSnapshot {
  const def = QUESTIONS[questionId], to = "2026-11-29T00:00:00.000Z";
  return { ...query, asOf: to, from: new Date(Date.parse(to) - def.days * 86400000).toISOString(), to, days: def.days,
    timeZone: "Asia/Shanghai", recordVisibility: "own-or-assigned", synthetic: true,
    metrics: def.metricIds.map((id, i) => ({ id, label: "业务记录", value: empty ? 0 : i + 1, status: "ready",
      definition: "保存记录按原父记录范围统计", timeField: "created_at", dedupKey: "id" })),
    sources: empty ? [] : [{ id: "source-child", recordId: "source-parent", kind: "marketing", title: "已保存任务",
      createdAt: "2026-11-28T00:00:00.000Z", href: "/ai-itrade/marketing", metricId: def.metricIds[0] }],
    sourceRecordIds: empty ? [] : ["source-parent"] };
}
function output(s: QuestionSnapshot = snapshot()) {
  return { summary: "仅为待核实建议，请结合已保存记录人工核对。", observations: s.metrics.map(m => ({ metricId: m.id, value: m.value!, text: "建议核对来源记录与保存口径。" })),
    nextChecks: [{ metricId: s.metrics[0].id, text: "请人工核实相关记录是否完整。" }] };
}
type Row = Record<string, unknown> & { id: string; projectId: string; enterpriseId: string; workspaceId: string; memberId: string; idempotencyKey: string; snapshot: QuestionSnapshot };
type SqlCall = { sql: string; values: unknown[] };
function fixture() {
  const rows = new Map<string, Row>(), parents = new Map<string, { owner: string }>();
  const calls: SqlCall[] = [], gates: { action: string; event: string; create?: boolean }[] = [], modelCalls: { kind: string; input: unknown }[] = [];
  let active = false, denied = false, sourceDenied = false, commitDenied = false, next: Partial<QuestionModelResult> = {}, reads = 0, assertions = 0;
  let modelHook: (() => Promise<void>) | undefined, source = snapshot(), runValid = true, traceValid = true;
  const visible = (row: Row) => row.projectId === scope.projectId && row.enterpriseId === scope.enterpriseId
    && row.workspaceId === scope.workspaceId && row.memberId === scope.memberId && parents.get(row.id)?.owner === scope.memberId;
  const raw = async (input: Prisma.Sql | TemplateStringsArray, ...args: unknown[]) => {
    assert.equal(active, true, "SQL belongs to original Gate tx");
    const call = Array.isArray(input) ? { sql: input.join("?"), values: args } : { sql: (input as Prisma.Sql).sql, values: (input as Prisma.Sql).values };
    call.sql = call.sql.replace(/\s+/g, " "); calls.push(call); const v = call.values;
    if (call.sql.includes("pg_advisory_xact_lock")) return [{ locked: true }];
    if (call.sql.startsWith("INSERT INTO ai_itrade_scoped_record")) { parents.set(v[0] as string, { owner: v[6] as string }); return 1; }
    if (call.sql.startsWith("INSERT INTO ai_itrade_business_question")) {
      const row = { id: v[0], projectId: v[1], enterpriseId: v[2], workspaceId: v[3], memberId: v[4], questionId: v[5], idempotencyKey: v[6],
        promptVersion: v[7], snapshot: JSON.parse(v[8] as string), status: v[9], answer: null, runId: null, traceId: null, errorCode: null,
        createdAt: new Date(1000), updatedAt: new Date(1000) } as Row;
      rows.set(row.id, row); return 1;
    }
    if (call.sql.startsWith("SELECT record_id AS id")) return [...rows.values()].filter(r => r.idempotencyKey === v[0] && visible(r)).map(r => ({ id: r.id }));
    if (call.sql.includes("WITH visible AS")) {
      const all = [...rows.values()].filter(visible); return [{ total: all.length, ids: all.slice(v.at(-1) as number, (v.at(-1) as number) + (v.at(-2) as number)).map(r => r.id) }];
    }
    if (call.sql.startsWith("SELECT q.record_id")) { const row = rows.get(v[0] as string); return row && visible(row) ? [structuredClone(row)] : []; }
    if (call.sql.startsWith("SELECT ar.id")) return runValid ? [{ id: v[0], status: next.status ?? "succeeded" }] : [];
    if (call.sql.startsWith("SELECT t.id")) return traceValid ? [{ id: v[0], status: next.status ?? "succeeded" }] : [];
    if (call.sql.startsWith("UPDATE ai_itrade_business_question")) {
      const row = rows.get(v[5] as string); if (!row || !visible(row) || (row.runId !== null && row.runId !== v[0])) return 0;
      Object.assign(row, { runId: v[0], traceId: row.traceId ?? v[1], status: v[2], answer: v[3] === null ? null : JSON.parse(v[3] as string), errorCode: v[4], updatedAt: new Date(2000) }); return 1;
    }
    throw new Error("Unexpected SQL " + call.sql);
  };
  const scope: BusinessScope = { tx: { $queryRaw: raw, $executeRaw: raw } as unknown as Prisma.TransactionClient,
    projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true };
  const access: QuestionBusinessAccessPort = { async run(_r, action, selection, operation) {
    gates.push({ action, event: selection.event, create: selection.create });
    assert.equal(selection.kind, "business-question");
    if (denied || selection.enterpriseId !== scope.enterpriseId) throw new ForbiddenException();
    const before = structuredClone([...rows]), parentBefore = structuredClone([...parents]); active = true;
    try {
      const result = await operation(scope);
      if (commitDenied) throw new ServiceUnavailableException();
      if (selection.create) {
        const id = (result as { id: string }).id; assert.equal(parents.get(id)?.owner, scope.memberId, "create returns real self-owned parent id to Gate");
      }
      return result;
    } catch (e) { rows.clear(); parents.clear(); for (const [k, v] of before) rows.set(k, v); for (const [k, v] of parentBefore) parents.set(k, v); throw e; }
    finally { active = false; }
  } };
  const snapshots: QuestionSnapshotPort = {
    async read(_scope, id) { assert.ok(active); reads++; return structuredClone(source.days === QUESTIONS[id].days && source.metrics.every(m => QUESTIONS[id].metricIds.includes(m.id)) && source.metrics.length === QUESTIONS[id].metricIds.length ? source : snapshot(id)); },
    async assert(_scope, saved) { assert.ok(active); assertions++; if (sourceDenied || (scope.recordVisibility === "own-or-assigned" && saved.recordVisibility === "enterprise")) throw new ForbiddenException(); },
  };
  const modelResult = async () => {
    assert.equal(active, false, "No model network while Gate/SQL locks are held");
    if (modelHook) await modelHook();
    const saved = rows.values().next().value?.snapshot ?? source;
    return { runId: "run-original", traceId: "trace-original", status: "succeeded", text: JSON.stringify(output(saved)), promptVersion: QUESTION_PROMPT_VERSION, ...next } as QuestionModelResult;
  };
  const model: QuestionModelPort = {
    async submit(_ctx, input) { modelCalls.push({ kind: "submit", input }); return modelResult(); },
    async read(_ctx, id) { modelCalls.push({ kind: "read", input: id }); return modelResult(); },
  };
  return { service: new BusinessQuestionsService(access, snapshots, model), scope, rows, parents, calls, gates, modelCalls,
    setSource: (s: QuestionSnapshot) => { source = s; }, sourceDeny: () => { sourceDenied = true; }, deny: () => { denied = true; },
    commitDeny: (v: boolean) => { commitDenied = v; }, setNext: (v: Partial<QuestionModelResult>) => { next = v; },
    modelHook: (hook: () => Promise<void>) => { modelHook = hook; }, runInvalid: () => { runValid = false; }, traceInvalid: () => { traceValid = false; },
    snapshotReads: () => reads, assertions: () => assertions };
}

test("fixed five questions bind days/selected metrics and reject client facts, identity and free questions", () => {
  for (const q of QUESTION_IDS) {
    assert.equal(questionInput(CreateQuestionDto, create(q)).questionId, q);
    assert.equal(questionSnapshot(snapshot(q), q, query.enterpriseId).days, QUESTIONS[q].days);
  }
  for (const extra of [{ questionId: "q6" }, { days: 90 }, { snapshot: snapshot() }, { role: "admin" }, { questionText: "free" }, { requestKey: "short" }, { requestKey: "非ASCII请求键禁止" }, { enterpriseId: "enterprise-A\n" }, { requestKey: "request-key-0001\n" }]) {
    assert.throws(() => questionInput(CreateQuestionDto, { ...create(), ...extra }), BadRequestException);
  }
  assert.equal(questionInput(QuestionListDto, { ...query, page: "2", pageSize: "10" }).page, 2);
  assert.throws(() => questionInput(QuestionListDto, { ...query, pageSize: 101 }), BadRequestException);
  assert.throws(() => questionInput(CreateQuestionDto, JSON.parse('{"enterpriseId":"enterprise-A","questionId":"q2","requestKey":"request-key-0001","__proto__":{"role":"admin"}}')), BadRequestException);
});

test("strict answer schema covers exact metric/value; rejects numeric prose, invented claims and extra keys", () => {
  const good = output(); assert.deepEqual(questionAnswer(JSON.stringify(good), snapshot()), good);
  const bad = [null, "not json", { ...good, debug: true }, { ...good, summary: "共有2项记录" }, { ...good, summary: "共有２项记录" },
    { ...good, summary: "业务数量说明收入增长" }, { ...good, summary: "This proves revenue growth" },
    { ...good, observations: good.observations.slice(1) }, { ...good, observations: [good.observations[0], good.observations[0]] },
    { ...good, observations: good.observations.map(o => ({ ...o, value: o.value + 1 })) },
    { ...good, observations: good.observations.map(o => ({ ...o, value: String(o.value) })) },
    { ...good, nextChecks: [{ metricId: "trade-documents", text: "核实记录" }] }, { ...good, summary: "字".repeat(601) },
    { ...good, nextChecks: Array(4).fill(good.nextChecks[0]) }, { ...good, observations: good.observations.map(o => ({ ...o, text: "效率提高" })) }];
  for (const value of bad) assert.throws(() => questionAnswer(value, snapshot()), /QUESTION_OUTPUT_INVALID/);
  assert.throws(() => questionAnswer(JSON.stringify(good).replace('"summary":', '"summary":"已保存建议","summary":'), snapshot()), /QUESTION_OUTPUT_INVALID/);
});

test("snapshot refuses unavailable/partial/oversized evidence; projection excludes source IDs and identity without truncating facts", () => {
  for (const change of [(s: QuestionSnapshot) => { s.metrics[0].status = "unavailable"; },
    (s: QuestionSnapshot) => { s.metrics[0].value = null; }, (s: QuestionSnapshot) => { s.metrics.pop(); },
    (s: QuestionSnapshot) => { s.sourceRecordIds = Array.from({ length: 501 }, (_, i) => "id-" + i); },
    (s: QuestionSnapshot) => { s.sources[0].title = "字".repeat(161); }, (s: QuestionSnapshot) => { s.sourceRecordIds = []; },
    (s: QuestionSnapshot) => { s.sources[0].createdAt = s.to; }, (s: QuestionSnapshot) => { s.sources.push(...Array(10).fill(s.sources[0])); }]) {
    const s = snapshot(); change(s); assert.throws(() => questionSnapshot(s, "q2", query.enterpriseId), ServiceUnavailableException);
  }
  const s = snapshot(), projected = JSON.parse(questionModelProjection(s));
  s.sources[0].id = "saved-generation:12"; assert.equal(questionSnapshot(s, "q2", s.enterpriseId).sources[0].id, "saved-generation:12");
  assert.equal(projected.metrics[1].value, s.metrics[1].value);
  for (const key of ["sourceRecordIds", "enterpriseId", "recordVisibility", "memberId", "workspaceId"]) assert.equal(Object.hasOwn(projected, key), false);
  const big = snapshot("q1"); big.metrics.forEach(m => { m.definition = "字".repeat(800); });
  assert.throws(() => questionModelProjection(big), ServiceUnavailableException);
});

test("explicit bounded disclaimers are allowed while positive or mixed unsupported claims still reject", () => {
  const s = snapshot();
  for (const summary of ["不能据此判断转化、产出效率或增长。", "不能当作转化漏斗或增长对比。", "处理量不代表收入、增长或效率。", "不构成漏斗或增长比较，也不能据此推断收入、转化或业务成效。", "时间窗口内计数不能用于跨期增长对比。"]) {
    assert.equal(questionAnswer({ ...output(s), summary }, s).summary, summary);
  }
  for (const summary of ["收入增长。", "不能据此判断转化，但是利润增长。", "不代表收入，但效率提升。", "不能当作转化漏斗或增长对比，实际增长良好。", "不能忽略收入增长。", "记录数量为１２。"]) {
    assert.throws(() => questionAnswer({ ...output(s), summary }, s));
  }
});

test("provider projection respects original field cap and redaction preserves every transmitted fact", () => {
  for (const q of QUESTION_IDS) {
    const saved = snapshot(q), projected = questionModelProjection(saved);
    assert.ok(projected.length <= 2000); assert.equal(redactAiExternalText(projected), projected);
    const parsed = JSON.parse(projected);
    assert.equal(parsed.days, saved.days); assert.equal(parsed.timeZone, saved.timeZone);
    assert.deepEqual(parsed.metrics.map((m: { id: string; value: number }) => [m.id, m.value]), saved.metrics.map(m => [m.id, m.value]));
    for (const key of ["asOf", "from", "to", "sources", "sourceRecordIds"]) assert.equal(Object.hasOwn(parsed, key), false);
  }
});

test("create persists legal self-owned parent, immutable snapshot and original Run after network outside Gate", async () => {
  const f = fixture(), detail = await f.service.create(req, create());
  assert.equal(detail.question.status, "succeeded"); assert.equal(detail.question.runId, "run-original"); assert.equal(detail.question.traceId, "trace-original");
  assert.deepEqual(detail.snapshot, snapshot()); assert.deepEqual(detail.answer, output());
  assert.deepEqual(f.gates.map(g => g.event), ["business-question.create", "business-question.settle"]);
  assert.equal(f.gates[0].create, true); assert.equal(f.rows.size, 1); assert.ok(f.assertions() >= 4);
  const input = f.modelCalls[0].input as QuestionModelInput;
  assert.equal(input.input.questionText, QUESTIONS.q2.title); assert.equal(input.input.questionId, "q2");
  assert.ok(!input.input.snapshotJson.includes("sourceRecordIds"));
  const sql = f.calls.filter(c => c.sql.startsWith("SELECT q.record_id"));
  assert.ok(sql.every(c => c.sql.includes("q.member_id = ? AND r.owner_member_id = ?") && c.sql.includes("r.status = 'active'") && c.sql.includes("q.workspace_id = ?")));
});

test("all five fixed API choices preserve their exact server-selected metrics", async () => {
  for (const q of QUESTION_IDS) {
    const f = fixture(), detail = await f.service.create(req, create(q));
    assert.equal(detail.question.status, "succeeded"); assert.equal(detail.question.days, QUESTIONS[q].days);
    assert.deepEqual(detail.snapshot.metrics.map(m => m.id), QUESTIONS[q].metricIds);
  }
});

test("same member/key reuses first asOf/Run; changed question conflicts; scopes isolate key hashes", async () => {
  const f = fixture(), first = await f.service.create(req, create());
  const changed = snapshot(); changed.metrics[0].value = 99; f.setSource(changed);
  const retry = await f.service.create(req, create()); assert.equal(retry.question.id, first.question.id); assert.deepEqual(retry.snapshot, first.snapshot);
  assert.equal(f.snapshotReads(), 1); assert.equal(f.modelCalls.length, 1);
  await assert.rejects(f.service.create(req, create("q3")), ConflictException);
  const other = fixture(); other.scope.memberId = "other-member"; await other.service.create(req, create());
  assert.notEqual((f.modelCalls[0].input as QuestionModelInput).idempotencyKey, (other.modelCalls[0].input as QuestionModelInput).idempotencyKey);
});

test("true empty snapshots save empty with no answer, Run or paid model; absent/unready data refuses admission", async () => {
  const f = fixture(); f.setSource(snapshot("q2", true)); const result = await f.service.create(req, create());
  assert.equal(result.question.status, "empty"); assert.equal(result.answer, null); assert.equal(result.question.runId, null);
  await f.service.refresh(req, result.question.id, query); assert.equal(f.modelCalls.length, 0);
  const missing = fixture(), s = snapshot(); s.metrics[0].status = "unavailable"; missing.setSource(s);
  await assert.rejects(missing.service.create(req, create()), ServiceUnavailableException); assert.equal(missing.rows.size, 0); assert.equal(missing.modelCalls.length, 0);
});

test("only current owner sees history/detail/export/refresh; role and assignment do not grant another answer", async () => {
  const f = fixture(), first = await f.service.create(req, create());
  const page = await f.service.list(req, { ...query, page: 1, pageSize: 1 }); assert.equal(page.total, 1); assert.equal(page.items[0].id, first.question.id);
  const file = await f.service.export(req, first.question.id, query); assert.equal(JSON.parse(file.bytes.toString()).question.id, first.question.id);
  f.scope.role = "admin"; f.scope.recordVisibility = "enterprise"; f.scope.memberId = "other-admin";
  assert.equal((await f.service.list(req, query)).total, 0);
  for (const call of [() => f.service.detail(req, first.question.id, query), () => f.service.export(req, first.question.id, query), () => f.service.refresh(req, first.question.id, query)]) await assert.rejects(call(), NotFoundException);
  assert.equal(f.modelCalls.length, 1);
});

test("saved sources reauthorize on every read/list/export/refresh and before model result commit", async () => {
  const f = fixture(), first = await f.service.create(req, create()); f.sourceDeny();
  for (const call of [() => f.service.list(req, query), () => f.service.detail(req, first.question.id, query), () => f.service.export(req, first.question.id, query), () => f.service.refresh(req, first.question.id, query)]) await assert.rejects(call(), ForbiddenException);
  assert.equal(f.modelCalls.length, 1);
  const late = fixture(); late.modelHook(async () => { late.sourceDeny(); });
  await assert.rejects(late.service.create(req, create()), ForbiddenException);
  const saved = [...late.rows.values()][0]; assert.equal(saved.answer, null); assert.equal(saved.runId, null); assert.equal(late.modelCalls.length, 1);
  // The fake AI owner retains its original call; business rejection never fabricates a free/failed Run.
});

test("invalid successful JSON fails business output with original Run/Trace retained and cannot later overwrite it", async () => {
  const f = fixture(); f.setNext({ text: "not JSON" }); const first = await f.service.create(req, create());
  assert.equal(first.question.status, "failed"); assert.equal(first.question.errorCode, "QUESTION_OUTPUT_INVALID"); assert.equal(first.question.runId, "run-original"); assert.equal(first.answer, null);
  const refreshed = await f.service.refresh(req, first.question.id, query);
  assert.equal(refreshed.question.status, "failed"); assert.equal(refreshed.answer, null); assert.equal(f.modelCalls[1].kind, "read");
});

test("explicit corrected-validator revalidation reads the same original Run without changing snapshot or an accepted answer", async () => {
  const f = fixture(), first = await f.service.create(req, create());
  const row = f.rows.get(first.question.id)!;
  // Legacy business-only false rejection; original model output has not changed.
  row.status = "failed"; row.errorCode = "QUESTION_OUTPUT_INVALID"; row.answer = null;
  const savedSnapshot = JSON.stringify(row.snapshot);
  const accepted = await f.service.refresh(req, first.question.id, query);
  assert.equal(accepted.question.status, "succeeded"); assert.deepEqual(accepted.answer, output());
  assert.equal(JSON.stringify(row.snapshot), savedSnapshot); assert.equal(f.snapshotReads(), 1);
  assert.deepEqual(f.modelCalls.map(c => c.kind), ["submit", "read"]); assert.equal(f.modelCalls[1].input, "run-original");
  f.setNext({ text: JSON.stringify({ ...output(), summary: "另一个不同的建议。" }) });
  assert.deepEqual((await f.service.refresh(req, first.question.id, query)).answer, accepted.answer);
});

test("original queued/running/unknown outcomes refresh only their bound Run and do not regress", async () => {
  const f = fixture(); f.setNext({ status: "running", text: undefined, traceId: undefined }); const first = await f.service.create(req, create());
  f.setNext({ status: "queued", text: undefined, traceId: undefined }); assert.equal((await f.service.refresh(req, first.question.id, query)).question.status, "running");
  f.setNext({ status: "unknown", text: undefined, outcomeUncertain: true });
  assert.equal((await f.service.refresh(req, first.question.id, query)).question.errorCode, "MODEL_OUTCOME_UNCERTAIN");
  f.setNext({ status: "failed", text: undefined, errorCode: "MODEL_OUTCOME_UNKNOWN" });
  assert.equal((await f.service.refresh(req, first.question.id, query)).question.errorCode, "MODEL_OUTCOME_UNCERTAIN");
  f.setNext({}); assert.equal((await f.service.refresh(req, first.question.id, query)).question.status, "succeeded");
  assert.deepEqual(f.modelCalls.map(c => c.kind), ["submit", "read", "read", "read", "read"]);
  assert.ok(f.modelCalls.slice(1).every(c => c.input === "run-original"));
});

test("in-flight and unknown attempt Traces do not freeze out the eventual original successful attempt", async () => {
  const f = fixture(); f.setNext({ status: "running", traceId: "trace-earlier-attempt", text: undefined });
  const first = await f.service.create(req, create()); assert.equal(first.question.traceId, null);
  f.setNext({ status: "failed", traceId: "trace-uncertain", errorCode: "MODEL_OUTCOME_UNKNOWN", text: undefined });
  assert.equal((await f.service.refresh(req, first.question.id, query)).question.traceId, null);
  f.setNext({ traceId: "trace-successful-attempt" });
  assert.equal((await f.service.refresh(req, first.question.id, query)).question.traceId, "trace-successful-attempt");
});

test("commit/audit failure rolls back admission and settlement; retry preserves original request key", async () => {
  const f = fixture(); f.commitDeny(true); await assert.rejects(f.service.create(req, create()), ServiceUnavailableException);
  assert.equal(f.rows.size, 0); assert.equal(f.parents.size, 0); assert.equal(f.modelCalls.length, 0);
  f.commitDeny(false); f.modelHook(async () => { f.commitDeny(true); });
  await assert.rejects(f.service.create(req, create()), ServiceUnavailableException); assert.equal([...f.rows.values()][0].runId, null);
  f.commitDeny(false); f.modelHook(async () => {}); await f.service.create(req, create());
  assert.equal((f.modelCalls[0].input as QuestionModelInput).idempotencyKey, (f.modelCalls[1].input as QuestionModelInput).idempotencyKey);
});

test("wrong original Run/Trace/prompt is rejected; model errors preserve status and suppress provider details", async () => {
  for (const mutate of [(f: ReturnType<typeof fixture>) => f.runInvalid(), (f: ReturnType<typeof fixture>) => f.traceInvalid(),
    (f: ReturnType<typeof fixture>) => f.setNext({ promptVersion: "wrong" })]) {
    const f = fixture(); mutate(f); await assert.rejects(f.service.create(req, create()), HttpException); assert.equal([...f.rows.values()][0].answer, null);
  }
  const f = fixture(); f.modelHook(async () => { throw new HttpException("provider-secret", 429); });
  await assert.rejects(f.service.create(req, create()), (error: unknown) => error instanceof HttpException && error.getStatus() === 429 && !JSON.stringify(error.getResponse()).includes("provider-secret"));
});

test("controller inherits guards/audit/no-store and Origin rejection; export headers wait for successful Gate commit", async () => {
  const f = fixture(), c = new BusinessQuestionsController(f.service, new ConfigService({ webUrl: "http://localhost:3655" }));
  assert.equal(Reflect.getMetadata("path", BusinessQuestionsController), "client/plugins/ai-itrade/business-questions");
  assert.equal(Reflect.getMetadata("__guards__", BusinessQuestionsController).length, 3);
  for (const name of ["create", "list", "detail", "refresh", "export"] as const) assert.equal(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, c[name]).kind, "business-question");
  const foreign = { headers: { origin: "https://foreign.invalid", "sec-fetch-site": "cross-site" } } as unknown as ClientRequest;
  assert.throws(() => c.create(foreign, create()), ForbiddenException); assert.throws(() => c.refresh(foreign, "id", query), ForbiddenException);
  const first = await c.create(req, create()); const events: string[] = [];
  const response = { setHeader(name: string) { events.push(name); }, end(bytes: Buffer) { assert.ok(bytes.length); events.push("end"); } } as unknown as ServerResponse;
  f.commitDeny(true); await assert.rejects(c.export(req, first.question.id, query, response), ServiceUnavailableException); assert.equal(events.length, 0);
  f.commitDeny(false); await c.export(req, first.question.id, query, response); assert.equal(events.at(-1), "end"); assert.ok(events.includes("Cache-Control"));
});
