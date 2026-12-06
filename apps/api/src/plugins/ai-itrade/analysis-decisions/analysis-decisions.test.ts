import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { DECISION_AGENT_CODE, DECISION_PROMPT_VERSION, type DecisionModelInput } from "../business-questions/ports";
import { DECISIONS, DECISION_IDS, type DecisionDetail } from "../business-questions/decision-types";
import { decisionAnswer, decisionSnapshot, questionAnswer, questionModelProjection, questionSnapshot } from "../business-questions/question-validation";
import { fixture, decisionFacts, output, req, query, create } from "../business-questions/test-fixture";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import { AnalysisDecisionsController, decisionRequestPipe } from "./analysis-decisions.controller";
import { CreateDecisionDto, decisionInput } from "./analysis-decisions.dto";
import { QuestionEnterpriseDto, QuestionListDto } from "../business-questions/business-questions.dto";
import { DECISION_WORD_MIME, renderDecisionWord } from "./word-renderer";

const input = (days: 7 | 30 | 90 = 30, requestKey = "decision-request-001") => ({ ...query, days, requestKey });

test("strict decision input accepts exactly three numeric periods and rejects client facts, identity and agent selectors", () => {
  for (const days of [7, 30, 90]) assert.equal(decisionInput({ ...input(), days }).days, days);
  for (const patch of [{ days: "7" }, { days: 14 }, { days: true }, { days: null }, { days: [] }, { requestKey: "short" },
    { enterpriseId: "enterprise-A\n" }, { facts: [] }, { answer: {} }, { scope: {} }, { agent: DECISION_AGENT_CODE }, { questionId: "d30" }, { snapshot: decisionFacts() }]) {
    assert.throws(() => decisionInput({ ...input(), ...patch }), BadRequestException);
  }
  assert.throws(() => decisionInput(JSON.parse('{"enterpriseId":"enterprise-A","days":30,"requestKey":"decision-request-001","__proto__":{}}')), BadRequestException);
  assert.throws(() => decisionRequestPipe(CreateDecisionDto).transform(JSON.parse('{"enterpriseId":"enterprise-A","days":30,"requestKey":"decision-request-001","__proto__":{}}')), BadRequestException);
  assert.throws(() => decisionRequestPipe(QuestionEnterpriseDto).transform({ ...query, facts: [] }), BadRequestException);
  assert.equal(decisionRequestPipe(QuestionListDto).transform({ ...query, page: "2" }).enterpriseId, query.enterpriseId);
});

test("all decision snapshots preserve eight canonical ordered values, definitions and bounded private-free projection", () => {
  for (const id of DECISION_IDS) {
    const s = decisionFacts(id), valid = decisionSnapshot(s, id, query.enterpriseId);
    assert.deepEqual(valid, s); assert.equal(valid.days, DECISIONS[id].days);
    assert.deepEqual(valid.metrics.map(m => m.value), [1, 2, 3, 4, 5, 6, 7, 8]);
    const projected = questionModelProjection(valid);
    assert.ok(projected.length <= 2000); assert.equal(redactAiExternalText(projected), projected);
    assert.deepEqual(JSON.parse(projected).metrics, valid.metrics.map(({ status: _status, ...m }) => m));
    assert.doesNotMatch(projected, /enterpriseId|sourceRecordIds|source-parent|manual-lead|contact|memberId|workspaceId/);
  }
  const bad = decisionFacts(); bad.metrics[0].definition = "incorrect";
  assert.throws(() => decisionSnapshot(bad, "d30", query.enterpriseId), ServiceUnavailableException);
  assert.throws(() => decisionSnapshot(decisionFacts("d7"), "d30", query.enterpriseId), ServiceUnavailableException);
  assert.throws(() => questionSnapshot(decisionFacts("d7"), "q1", query.enterpriseId), ServiceUnavailableException);
  assert.throws(() => questionAnswer(output(decisionFacts()), decisionFacts() as never), /QUESTION_OUTPUT_INVALID/);
});

test("decision answer requires eight exact observations and at most three fact-bound actions without causal or financial claims", () => {
  const s = decisionFacts(), good = output(s);
  assert.deepEqual(decisionAnswer(JSON.stringify(good), s), good);
  for (const bad of [{ ...good, observations: good.observations.slice(0, 6) }, { ...good, observations: [...good.observations].reverse() },
    { ...good, observations: good.observations.map(o => ({ ...o, value: o.value + 1 })) }, { ...good, summary: "记录导致成交提升。" },
    { ...good, summary: "风险分降低。" }, { ...good, summary: "业务增长良好。" }, { ...good, summary: "有八类记录，总量是8。" },
    { ...good, summary: "已收到一百条线索。" }, { ...good, summary: "记录少说明没有风险。" },
    { ...good, nextChecks: [{ metricId: "income", text: "核实记录" }] }, { ...good, nextChecks: Array(4).fill(good.nextChecks[0]) }]) {
    assert.throws(() => decisionAnswer(bad, s), /QUESTION_OUTPUT_INVALID/);
  }
  assert.equal(decisionAnswer({ ...good, summary: "计数不能据此推断收入或成交。" }, s).summary, "计数不能据此推断收入或成交。");
});

test("extension sources validate manual nullable publication and reject unknown or mismatched metadata", () => {
  const s = decisionFacts(); assert.equal(decisionSnapshot(s, "d30", s.enterpriseId).sources[0].kind, "lead");
  for (const patch of [{ campaignId: null }, { publicationId: "../secret" }, { status: "converted" }, { contactName: "private" }, { kind: "publication" }]) {
    const copy = structuredClone(s); Object.assign(copy.sources[0], patch);
    assert.throws(() => decisionSnapshot(copy, "d30", s.enterpriseId), ServiceUnavailableException);
  }
});

test("all decision periods persist in original parent/child with original transaction and fixed decision agent binding", async () => {
  for (const days of [7, 30, 90] as const) {
    const f = fixture(true), detail = await f.service.createDecision(req, input(days));
    assert.equal(detail.question.status, "succeeded"); assert.equal(detail.question.questionId, `d${days}`); assert.equal(detail.snapshot.days, days);
    assert.deepEqual(detail.snapshot.metrics.map(m => m.value), [1, 2, 3, 4, 5, 6, 7, 8]); assert.equal(f.rows.size, 1); assert.equal(f.parents.size, 1);
    const submitted = f.modelCalls[0].input as DecisionModelInput;
    assert.equal(submitted.input.questionId, `d${days}`); assert.equal(submitted.input.questionText, "业务综合分析报告");
    assert.ok(f.calls.filter(c => c.sql.startsWith("SELECT ar.id") || c.sql.startsWith("SELECT t.id")).every(c => c.values.includes(DECISION_AGENT_CODE)));
    assert.equal([...f.rows.values()][0].promptVersion, DECISION_PROMPT_VERSION);
  }
});

test("real decisions preserve synthetic isolation; empty snapshots skip every model path and still export bounded Word", async () => {
  for (const synthetic of [true, false]) {
    const f = fixture(true), facts = decisionFacts("d30", true); facts.synthetic = synthetic; f.scope.synthetic = synthetic; f.setSource(facts);
    const detail = await f.service.createDecision(req, input());
    assert.equal(detail.question.status, "empty"); assert.equal(detail.question.runId, null); assert.equal(detail.answer, null);
    await f.service.refreshDecision(req, detail.question.id, query);
    const file = await f.service.wordDecision(req, detail.question.id, query);
    assert.ok(file.bytes.length > 1000 && file.bytes.length <= 5 * 1024 * 1024); assert.equal(file.bytes.subarray(0, 2).toString(), "PK");
    assert.equal(file.originalName, `analysis-decision-${detail.question.id}.docx`); assert.equal(f.modelCalls.length, 0);
  }
  const mismatch = fixture(true); mismatch.scope.synthetic = false;
  await assert.rejects(mismatch.service.createDecision(req, input()), ServiceUnavailableException); assert.equal(mismatch.modelCalls.length, 0);
  const real = fixture(true), facts = decisionFacts(); facts.synthetic = false; real.scope.synthetic = false; real.setSource(facts);
  assert.equal((await real.service.createDecision(req, input())).snapshot.synthetic, false);
});

test("new and legacy lists filter server-side and detail/refresh/export paths cannot cross type families", async () => {
  const f = fixture(true), old = await f.service.create(req, create()), report = await f.service.createDecision(req, input());
  assert.deepEqual((await f.service.list(req, query)).items.map(q => q.questionId), ["q2"]);
  assert.deepEqual((await f.service.listDecisions(req, query)).items.map(q => q.questionId), ["d30"]);
  assert.equal((await f.service.listDecisions(req, query)).total, 1);
  assert.ok(f.calls.filter(c => c.sql.includes("WITH visible AS")).every(c => c.sql.includes("q.question_id IN")));
  for (const call of [() => f.service.detail(req, report.question.id, query), () => f.service.refresh(req, report.question.id, query),
    () => f.service.export(req, report.question.id, query), () => f.service.decisionDetail(req, old.question.id, query),
    () => f.service.refreshDecision(req, old.question.id, query), () => f.service.wordDecision(req, old.question.id, query)]) await assert.rejects(call(), NotFoundException);
  await assert.rejects(f.service.createDecision(req, input(30, create().requestKey)), ConflictException);
});

test("same decision key binds the first snapshot and recovers unknown Run via read without re-admission", async () => {
  const f = fixture(true); f.setNext({ status: "unknown", traceId: "uncertain-attempt", text: undefined });
  const first = await f.service.createDecision(req, input()); assert.equal(first.question.errorCode, "MODEL_OUTCOME_UNCERTAIN"); assert.equal(first.question.traceId, null);
  const changed = decisionFacts(); changed.metrics[0].value = 99; f.setSource(changed); f.setNext({ traceId: "successful-attempt" });
  const recovered = await f.service.createDecision(req, input());
  assert.equal(recovered.question.status, "succeeded"); assert.equal(recovered.question.runId, first.question.runId); assert.equal(recovered.question.traceId, "successful-attempt");
  assert.deepEqual(recovered.snapshot, first.snapshot); assert.equal(f.snapshotReads(), 1); assert.deepEqual(f.modelCalls.map(c => c.kind), ["submit", "read"]);
  await assert.rejects(f.service.createDecision(req, input(7)), ConflictException);
});

test("uncertain transport before binding retains immutable snapshot and reuses original submit key", async () => {
  const f = fixture(true); f.modelHook(async () => { throw new Error("transport-secret"); });
  await assert.rejects(f.service.createDecision(req, input()), ServiceUnavailableException);
  const first = [...f.rows.values()][0]; assert.equal(first.runId, null);
  f.modelHook(async () => {}); await f.service.createDecision(req, input());
  assert.equal(f.snapshotReads(), 1); assert.equal((f.modelCalls[0].input as DecisionModelInput).idempotencyKey, (f.modelCalls[1].input as DecisionModelInput).idempotencyKey);
});

test("all saved decision operations recheck permission and every source, including late revocation", async () => {
  for (const revoke of ["source", "permission"] as const) {
    const f = fixture(true), saved = await f.service.createDecision(req, input()); if (revoke === "source") f.sourceDeny(); else f.deny();
    for (const call of [() => f.service.listDecisions(req, query), () => f.service.decisionDetail(req, saved.question.id, query),
      () => f.service.refreshDecision(req, saved.question.id, query), () => f.service.wordDecision(req, saved.question.id, query)]) await assert.rejects(call(), ForbiddenException);
    assert.equal(f.modelCalls.length, 1);
  }
  const late = fixture(true); late.modelHook(async () => { late.sourceDeny(); });
  await assert.rejects(late.service.createDecision(req, input()), ForbiddenException); assert.equal([...late.rows.values()][0].answer, null);
  const reduced = fixture(true), facts = decisionFacts(); facts.recordVisibility = "enterprise"; reduced.scope.recordVisibility = "enterprise"; reduced.setSource(facts);
  const saved = await reduced.service.createDecision(req, input()); reduced.scope.recordVisibility = "own-or-assigned";
  await assert.rejects(reduced.service.wordDecision(req, saved.question.id, query), ForbiddenException);
});

test("late identity and saved-fact changes reject model settlement; newly arriving facts never rewrite original snapshot", async () => {
  for (const change of ["identity", "facts"] as const) {
    const f = fixture(true); f.modelHook(async () => {
      if (change === "identity") f.scope.memberId = "other-member";
      else [...f.rows.values()][0].snapshot.metrics[0].value = 99;
    });
    await assert.rejects(f.service.createDecision(req, input()), ConflictException); assert.equal([...f.rows.values()][0].answer, null);
  }
  const f = fixture(true); f.modelHook(async () => { const changed = decisionFacts(); changed.metrics[0].value = 99; f.setSource(changed); });
  const saved = await f.service.createDecision(req, input()); assert.equal(saved.snapshot.metrics[0].value, 1);
});

test("AI execute/read denial remains independent from business view/export; wrong prompt or original Run fails closed", async () => {
  const f = fixture(true); f.modelHook(async () => { throw new ForbiddenException("ai-secret"); });
  await assert.rejects(f.service.createDecision(req, input()), e => e instanceof HttpException && e.getStatus() === 403 && !JSON.stringify(e.getResponse()).includes("ai-secret"));
  const queued = [...f.rows.values()][0]; assert.equal((await f.service.decisionDetail(req, queued.id, query)).question.status, "queued");
  await assert.rejects(f.service.wordDecision(req, queued.id, query), ConflictException);
  for (const change of ["prompt", "run"] as const) {
    const invalid = fixture(true); if (change === "prompt") invalid.setNext({ promptVersion: "itrade-business-questions/v1" }); else invalid.runInvalid();
    await assert.rejects(invalid.service.createDecision(req, input()), HttpException); assert.equal([...invalid.rows.values()][0].answer, null);
  }
});

test("Word controller preserves inherited guards/origin/audit contract, exact MIME and commit-before-headers", async () => {
  const f = fixture(true), controller = new AnalysisDecisionsController(f.service, new ConfigService({ webUrl: "http://localhost:3655" }));
  assert.equal(Reflect.getMetadata("path", AnalysisDecisionsController), "client/plugins/ai-itrade/analysis-decisions");
  assert.equal(Reflect.getMetadata("__guards__", AnalysisDecisionsController).length, 3);
  for (const name of ["create", "list", "detail", "refresh", "word"] as const) assert.equal(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, controller[name]).kind, "business-question");
  const foreign = { headers: { origin: "https://foreign.invalid", "sec-fetch-site": "cross-site" } } as unknown as ClientRequest;
  assert.throws(() => controller.create(foreign, input()), ForbiddenException); assert.throws(() => controller.refresh(foreign, "id", query), ForbiddenException);
  const saved = await controller.create(req, input()), headers = new Map<string, unknown>(); let bytes: Buffer | undefined;
  const response = { setHeader(k: string, v: unknown) { headers.set(k, v); }, end(v: Buffer) { bytes = v; } } as unknown as ServerResponse;
  const calls = f.modelCalls.length; f.commitDeny(true);
  await assert.rejects(controller.word(req, saved.question.id, query, response), ServiceUnavailableException); assert.equal(headers.size, 0); assert.equal(bytes, undefined);
  f.commitDeny(false); await controller.word(req, saved.question.id, query, response);
  assert.equal(headers.get("Content-Type"), DECISION_WORD_MIME); assert.equal(headers.get("Content-Disposition"), `attachment; filename="analysis-decision-${saved.question.id}.docx"`);
  assert.equal(headers.get("Content-Length"), bytes!.length); assert.equal(f.modelCalls.length, calls);
  await assert.rejects(renderDecisionWord({ ...saved, question: { ...saved.question, status: "running" } } as DecisionDetail), /DECISION_REPORT_NOT_READY/);
});

test("Word renders the immutable selected snapshot with cover, eight values, native pagination and no external relationships", async () => {
  for (const empty of [false, true]) {
    const f = fixture(true); if (empty) f.setSource(decisionFacts("d30", true));
    const saved = await f.service.createDecision(req, input()), before = JSON.stringify(saved);
    const bytes = await renderDecisionWord(saved), archive = unzipSync(bytes), xml = strFromU8(archive["word/document.xml"]);
    for (const value of ["业务综合分析报告", query.enterpriseId, "报告摘要", "重点发现", "优先行动建议", "统计口径与覆盖范围", "已保存来源", ...saved.snapshot.metrics.map(m => m.label)]) assert.ok(xml.includes(value), value);
    for (const metric of saved.snapshot.metrics) assert.ok(xml.includes(`<w:t xml:space="preserve">${metric.value}</w:t>`));
    assert.match(xml, /w:pageBreakBefore/); assert.match(xml, /w:tblHeader/); assert.match(xml, /w:cantSplit/); assert.match(xml, /Heading1/);
    assert.match(strFromU8(archive["word/header1.xml"]), /AI-iTrade/); assert.match(strFromU8(archive["word/footer1.xml"]), /PAGE/);
    assert.match(strFromU8(archive["word/styles.xml"]), /Noto Sans CJK SC/);
    assert.doesNotMatch(strFromU8(archive["word/_rels/document.xml.rels"]), /TargetMode="External"/);
    if (empty) assert.match(xml, /未调用 AI/); else assert.ok(xml.includes(saved.answer!.summary));
    assert.equal(JSON.stringify(saved), before); assert.ok(bytes.length <= 5 * 1024 * 1024);
  }
});
