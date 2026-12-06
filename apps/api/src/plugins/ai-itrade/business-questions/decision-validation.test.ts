import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { decisionAnswer, questionAnswer } from "./question-validation";
import { decisionFacts, fixture, output, query, req, snapshot } from "./test-fixture";

test("decision metadata counts are proven by the saved schema without allowing business quantities or altered values", () => {
  const saved = decisionFacts(), good = output(saved);
  for (const summary of ["授权统计包含八项指标。", "该快照列出了八类统计指标。", "请按八个指标的各自定义核对。", "快照保存八项计数记录。"])
    assert.equal(decisionAnswer({ ...good, summary }, saved).summary, summary);
  for (const summary of ["授权统计包含七项指标。", "该快照包含九类统计指标。", "记录包含八条线索。", "已保存八项业务记录。",
    "报告有八项指标和一百条线索。", "该快照含8项指标。", "共有八个客户。", "线索成交八成。"])
    assert.throws(() => decisionAnswer({ ...good, summary }, saved), /QUESTION_OUTPUT_INVALID/);
  const approved = { ...good, summary: "快照保存八项计数记录。" };
  assert.throws(() => decisionAnswer({ ...approved, observations: good.observations.map(o => ({ ...o, value: o.value + 1 })) }, saved), /QUESTION_OUTPUT_INVALID/);
  assert.throws(() => decisionAnswer({ ...approved, observations: good.observations.slice(1) }, saved), /QUESTION_OUTPUT_INVALID/);
  const original = JSON.stringify(approved), before = JSON.stringify(saved);
  assert.deepEqual(decisionAnswer(original, saved), approved); assert.equal(JSON.stringify(saved), before);
});

test("explicit denials and misreading cautions are accepted independently in summary, observations and actions", () => {
  const saved = decisionFacts(), good = output(saved);
  const reminders = ["空白计数不表明没有风险。", "记录缺口不表示不存在风险。", "计数并不表示安全无虞。",
    "请避免误解为收入增长。", "请避免误判为成交结论。", "不能据此说明风险水平。", "不得误读为成交数。"];
  for (const text of reminders) {
    assert.equal(decisionAnswer({ ...good, summary: text }, saved).summary, text);
    assert.equal(decisionAnswer({ ...good, observations: good.observations.map((o, i) => i === 0 ? { ...o, text } : o) }, saved).observations[0].text, text);
    assert.equal(decisionAnswer({ ...good, nextChecks: [{ metricId: saved.metrics[0].id, text }] }, saved).nextChecks[0].text, text);
  }
});

test("disclaimers cannot carry positive revenue, deal or risk claims through punctuation, conjunctions or preceding conclusions", () => {
  const saved = decisionFacts(), good = output(saved);
  for (const summary of ["收入增长。", "成交增加。", "风险水平下降。", "不存在风险。", "没有风险。", "安全无虞。",
    "不表示没有风险但收入增长。", "不表示不存在风险然而成交增加。", "不表明无风险，收入已增长。",
    "避免误读为成交数；风险降低。", "避免误解为收入仍然增长。", "不表示风险下降且利润增长。",
    "避免误读为成交并确认收入增长。", "不代表收入也说明成交增加。", "收入增长不表示不存在风险。",
    "风险降低不能据此说明收入。", "成交增加后避免误判为收入。", "不能据此判断收入，不过成交增长。",
    "并非不表示收入增长。", "不要避免误读为成交数。"])
    assert.throws(() => decisionAnswer({ ...good, summary }, saved), /QUESTION_OUTPUT_INVALID/, summary);
});

test("legacy five-question narrative rules keep their original metadata and disclaimer behavior", () => {
  const saved = snapshot(), good = output(saved);
  for (const summary of ["这份说明包含七项指标。", "不能据此推断收入或增长。"])
    assert.equal(questionAnswer({ ...good, summary }, saved).summary, summary);
  for (const summary of ["请避免误读为收入增长。", "收入增长。", "不表示收入增长。", "不能据此推断收入但实际利润增长。"])
    assert.throws(() => questionAnswer({ ...good, summary }, saved), /QUESTION_OUTPUT_INVALID/);
});

test("explicit refresh accepts the unchanged original synthetic Run output after a validator-only correction", async () => {
  const f = fixture(true), facts = decisionFacts(), original = { ...output(facts), summary: "快照保存八项计数记录。空白计数不表示不存在风险。",
    nextChecks: [{ metricId: facts.metrics[0].id, text: "核对统计定义，避免误读为收入或成交数。" }] };
  const text = JSON.stringify(original); f.setNext({ text });
  const accepted = await f.service.createDecision(req, { ...query, days: 30, requestKey: "validation-recovery-001" });
  const row = f.rows.get(accepted.question.id)!, before = JSON.stringify(row.snapshot), runId = row.runId;
  // Model owner output stays unchanged; emulate the previously saved business-only validator failure.
  row.status = "failed"; row.errorCode = "QUESTION_OUTPUT_INVALID"; row.answer = null;
  const recovered = await f.service.refreshDecision(req, accepted.question.id, query);
  assert.equal(recovered.question.status, "succeeded"); assert.equal(recovered.question.runId, runId);
  assert.deepEqual(recovered.answer, original); assert.equal(JSON.stringify(row.snapshot), before);
  assert.deepEqual(f.modelCalls.map(call => call.kind), ["submit", "read"]); assert.equal(f.modelCalls[1].input, runId);
  assert.equal(f.snapshotReads(), 1);
});
