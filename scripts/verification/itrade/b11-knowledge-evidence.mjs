import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
const read = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + name), 'utf8'));
const http = read('B11-knowledge-acceptance.json'), denial = read('B11-knowledge-denials.json'), native = read('B11-knowledge-native.json');
assert.equal(http.status, 'CHECKS_VERIFIED_OWNER_CHECK_PENDING'); assert.equal(http.crud, 'PASS'); assert.equal(http.questions, 'PASS');
assert.equal(http.requests.length, 159); assert.equal(http.checks.length, 22); assert.equal(http.providerResults.length, 3);
assert.equal(denial.status, 'PASS'); assert.equal(denial.checks.length, 6); assert.equal(denial.inferenceRequests, 0);
for (const report of [http, denial]) {
  assert.ok(report.requests.every(r => r.pass && (Array.isArray(r.expected) ? r.expected : [r.expected]).includes(r.status)));
  assert.ok(report.checks.every(r => r.status === 'PASS'));
}
assert.equal(native.status, 'PASS');
for (const key of ['keyboardSubmit', 'answerAndExactCitationObserved', 'sourceModalAndEscape', 'immutableV1OfFourRead',
  'realLogoutObserved', 'emailPasswordRelogin', 'reloginHistoryAndAnswerRecovered']) assert.equal(native[key], true);
const actual = await withTestDatabase(async db => {
  for (const p of [...http.providerResults, native.provider]) {
    const { rows: [q] } = await db.query(`SELECT q.id,q.status,q.answer,q.runtime_job_id,q.trace_id,q.ai_run_id,q.application_code,
      r.status AS run_status,r.job_id,t.status AS trace_status
      FROM ai_knowledge_question q JOIN ai_agent_run r ON r.id=q.ai_run_id JOIN ai_execution_trace t ON t.id=q.trace_id
      WHERE q.id=$1 AND q.ai_run_id=$2 AND q.trace_id=$3`, [p.questionId, p.runId, p.traceId]);
    assert.ok(q); assert.equal(q.status, 'answered'); assert.ok(q.answer); assert.equal(q.runtime_job_id, p.jobId);
    assert.equal(q.job_id, p.jobId); assert.equal(q.run_status, 'succeeded'); assert.equal(q.trace_status, 'succeeded');
    assert.equal(q.application_code, 'ai-itrade');
    for (const source of p.sources ?? []) {
      assert.equal((await db.query('SELECT 1 FROM ai_knowledge_document_version WHERE document_id=$1 AND revision=$2', [source.documentId, source.revision])).rowCount, 1);
    }
  }
  const { rows: [expired] } = await db.query('SELECT query,answer,citations,content_purged_at,ai_run_id FROM ai_knowledge_question WHERE id=$1', [denial.expiredQuestionId]);
  assert.equal(expired.query, ''); assert.equal(expired.answer, null); assert.equal(expired.citations, null); assert.ok(expired.content_purged_at); assert.equal(expired.ai_run_id, null);
  const { rows: [migration] } = await db.query("SELECT finished_at,rolled_back_at FROM _prisma_migrations WHERE migration_name='20261129220500_ai_itrade_knowledge_application'");
  assert.ok(migration.finished_at); assert.equal(migration.rolled_back_at, null);
  const { rows: [budget] } = await db.query(`SELECT count(*)::int slots,b.used_nanos::text nanos,b.limit_nanos::text ceiling
    FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id
    WHERE b.run_key='application:2026-11' GROUP BY b.id`);
  assert.equal(budget.slots, 28); assert.equal(budget.ceiling, '1000000000'); assert.ok(BigInt(budget.nanos) <= 1000000000n);
  return { originalQuestionRunJobTraceBindings: 4, originalExpiryPurged: true, migration55: true, slots: budget.slots };
});
console.log(JSON.stringify({ status: 'PASS', actual, realHttp: http.requests.length + denial.requests.length,
  providerCallsByThisCheck: 0, nativeRelogin: true, finalCleanHeadScreenshots: 'REQUIRED_AT_EXIT',
  notClaimed: ['vector search', 'OCR/PDF', 'industry databases', '10GB import', 'public delivery', 'supplier bill', 'parent acceptance'] }));
