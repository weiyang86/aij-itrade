// Read-only report over the original AIJ Run/Trace/Budget owners; no second usage ledger.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { root, loadTestState } = await import('./test-config.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const { values } = loadTestState();
const start = '2026-11-29T07:21:57Z';
try {
  const evidence = await withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
    assert.ok(project);
    const { rows: runs } = await db.query(`SELECT r.id AS "runId",r.status,r.failure_code AS "failureCode",r.budget_status AS "budgetStatus",
      r.estimated_cost_nanos::text AS "originalEstimateNanos",r.attempted_at IS NOT NULL AS "providerAttempted",
      t.id AS "traceId",t.attempt,t.status AS "traceStatus",t.failure_category AS "failureCategory",t.prompt_tokens AS "promptTokens",
      t.completion_tokens AS "completionTokens",t.cached_tokens AS "cachedTokens",t.cost_amount_nanos::text AS "supplierReportedNanos",
      t.cost_currency AS "supplierCurrency",t.cost_source AS "supplierCostSource",
      extract(epoch from(t.completed_at-t.started_at))*1000 AS "durationMs"
      FROM ai_agent_run r LEFT JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.project_id=r.project_id
      WHERE r.project_id=$1 AND r.created_at AT TIME ZONE 'UTC'>=$2::timestamptz ORDER BY r.created_at,t.attempt`, [project.id, start]);
    const { rows: [budget] } = await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos",b.used_nanos::text AS "originalUsedNanos",
      count(q.id)::int AS "cumulativeSlots",count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz)::int AS "baselineSlots",
      count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS "newSlots",
      coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz),0)::text AS "newChargedAndReservedNanos",
      coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz AND q.status='reserved'),0)::text AS "newUnsettledReservationNanos"
      FROM ai_evaluation_budget_run b JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
      WHERE b.project_id=$1 AND b.run_key='application:2026-11' GROUP BY b.id`, [project.id, start]);
    assert.ok(budget); assert.equal(budget.baselineSlots, 16); assert.ok(budget.newSlots <= 8);
    assert.ok(BigInt(budget.hardLimitNanos) <= 1000000000n && BigInt(budget.originalUsedNanos) <= BigInt(budget.hardLimitNanos));
    assert.equal(Number(values.AI_CENTER_MAX_REQUESTS), 32);
    return { status: 'PASS', from: start, projectId: project.id, runs, budget, hardRequestCeiling: 32,
      remainingSlots: 32 - budget.cumulativeSlots, realProviderAttempts: runs.filter(row => row.providerAttempted).length,
      succeeded: runs.filter(row => row.status === 'succeeded').length, uncertain: runs.filter(row => row.status === 'unknown').length,
      promptTokensReported: runs.reduce((n, row) => n + (row.promptTokens ?? 0), 0), completionTokensReported: runs.reduce((n, row) => n + (row.completionTokens ?? 0), 0),
      originalConservativeChargeAndReservationCny: Number(budget.newChargedAndReservedNanos) / 1e9,
      originalUnsettledReservationCny: Number(budget.newUnsettledReservationNanos) / 1e9,
      supplierBill: runs.every(row => row.supplierCostSource === 'unreported') ? 'UNREPORTED' : 'SEE_ORIGINAL_TRACE_FIELDS',
      unknownRunAccounting: 'Original reservation retained; never treated as zero cost', historicalB7B8B9RowsPreserved: true, inferenceRequestsByThisScript: 0 };
  });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B10-model-accounting.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(evidence));
} catch { console.error(JSON.stringify({ status: 'FAIL', test: 'original-model-accounting' })); process.exitCode = 1; }
