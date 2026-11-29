// Root-only explicit single-question admission. Reuses the original guarded environment and AI owner.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.equal(process.argv[2], '--execute'); assert.match(process.argv[3] ?? '', /^q[1-5]$/);
const newAfterInvalid = process.argv[4] === '--new-after-invalid', revalidate = process.argv[4] === '--revalidate-original';
assert.equal(process.argv.length, newAfterInvalid || revalidate ? 5 : 4);
const questionId = process.argv[3], { createB9TestHttp } = await import('./b9-test-http.mjs'), h = await createB9TestHttp();
const path = resolve(h.directory, 'B10-questions-reference.json'), evidencePath = resolve(h.root, '.artifacts/itrade-test/B10-real-' + questionId + '.json');
if (existsSync(evidencePath)) copyFileSync(evidencePath, evidencePath + '.previous-' + Date.now());
const reference = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { instanceId: h.owner.instanceId, projectId: h.projectId, slots: [] };
assert.equal(reference.instanceId, h.owner.instanceId); assert.equal(reference.projectId, h.projectId);
let slot = reference.slots.find(s => s.questionId === questionId);
if (newAfterInvalid) {
  assert.ok(slot?.id);
  const row = (await h.sql("SELECT q.error_code,r.status FROM ai_itrade_business_question q JOIN ai_agent_run r ON r.id=q.ai_run_id WHERE q.record_id=$1 AND q.status='failed'", [slot.id])).rows[0];
  assert.equal(row.error_code, 'QUESTION_OUTPUT_INVALID'); assert.equal(row.status, 'succeeded');
  reference.priorInvalidAttempts ??= []; reference.priorInvalidAttempts.push(slot);
  reference.slots = reference.slots.filter(s => s !== slot); slot = undefined;
}
if (!slot) { slot = { questionId, member: questionId === 'q5' ? 2 : 0, enterpriseId: h.fixture.enterprises[0].id, requestKey: 'b10-' + randomUUID() }; reference.slots.push(slot); h.persist('B10-questions-reference.json', reference); }
let stage = 'ready', detail;
try {
  const ready = await h.anonymous('ready', '/ready', 200); assert.equal(ready.data.status, 'ready');
  const budget = (await h.sql("SELECT count(q.id)::int n FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id WHERE b.project_id=$1 AND b.run_key='application:2026-11'", [h.projectId])).rows[0];
  assert.ok(budget.n >= 16 && budget.n <= 24 && budget.n < 32);
  await h.login(slot.member);
  stage = 'admit';
  const base = '/client/plugins/ai-itrade/business-questions';
  detail = (await h.client(slot.member, 'create', base, 201, { method: 'POST', body: { enterpriseId: slot.enterpriseId, questionId, requestKey: slot.requestKey } })).data;
  Object.assign(slot, { id: detail.question.id, runId: detail.question.runId, status: detail.question.status }); h.persist('B10-questions-reference.json', reference);
  if (revalidate) {
    assert.ok(detail.question.runId);
    detail = (await h.client(slot.member, 'revalidate_original', base + '/' + slot.id + '/refresh', 201,
      { method: 'POST', body: { enterpriseId: slot.enterpriseId } })).data;
    Object.assign(slot, { runId: detail.question.runId, traceId: detail.question.traceId, status: detail.question.status }); h.persist('B10-questions-reference.json', reference);
  }
  stage = 'original-run';
  for (let i = 0; i < 20 && ['queued', 'running'].includes(detail.question.status); i++) {
    await new Promise(done => setTimeout(done, 1000));
    detail = (await h.client(slot.member, 'refresh_' + i, base + '/' + slot.id + '/refresh', 201, { method: 'POST', body: { enterpriseId: slot.enterpriseId } })).data;
    Object.assign(slot, { runId: detail.question.runId, traceId: detail.question.traceId, status: detail.question.status }); h.persist('B10-questions-reference.json', reference);
  }
  assert.equal(detail.question.status, 'succeeded'); assert.ok(detail.answer && detail.question.runId && detail.question.traceId);
  const saved = (await h.sql('SELECT snapshot,answer,ai_run_id,trace_id FROM ai_itrade_business_question WHERE record_id=$1', [slot.id])).rows[0];
  assert.deepEqual(saved.snapshot, detail.snapshot); assert.deepEqual(saved.answer, detail.answer);
  const trace = (await h.sql("SELECT r.status,t.status AS trace_status FROM ai_agent_run r JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.id=$2 WHERE r.id=$1 AND r.agent_code='itrade-business-questions-v1'", [slot.runId, slot.traceId])).rows[0];
  assert.equal(trace.status, 'succeeded'); assert.equal(trace.trace_status, 'succeeded');
  const evidence = { status: 'PASS', questionId, id: slot.id, enterpriseId: slot.enterpriseId, member: slot.member, runId: slot.runId, traceId: slot.traceId,
    snapshot: detail.snapshot, answer: detail.answer, requests: h.requests, source: 'REAL_PROVIDER_AND_POSTGRES', observedAt: new Date().toISOString() };
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', questionId, runId: slot.runId, traceId: slot.traceId, sourceRecords: detail.snapshot.sourceRecordIds.length }));
} catch (error) {
  writeFileSync(evidencePath, JSON.stringify({ status: 'FAIL', stage, questionId, id: slot.id, runId: slot.runId, statusObserved: detail?.question.status,
    errorCode: detail?.question.errorCode, requests: h.requests }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, questionId, message: String(error.message).slice(0, 200) })); process.exitCode = 1;
}
