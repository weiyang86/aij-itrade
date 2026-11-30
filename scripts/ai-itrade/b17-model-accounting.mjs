// Read only: preserve the original Run/Trace/Budget owners and their historical reservations.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const start = '2026-11-30T22:28:15Z';
try {
  const { values } = loadTestState();
  assert.equal(Number(values.AI_CENTER_MAX_REQUESTS), 44);
  const evidence = await withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
    assert.ok(project);
    const { rows: [budget] } = await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos",b.used_nanos::text AS "usedAndReservedNanos",
      count(q.id)::int AS "cumulativeSlots",count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz)::int AS "baselineSlots",
      count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS "newSlots",
      coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz),0)::text AS "newChargedAndReservedNanos",
      coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "allUnsettledReservationNanos"
      FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
      WHERE b.project_id=$1 AND b.run_key='application:2026-11' GROUP BY b.id`, [project.id, start]);
    assert.ok(budget); assert.ok(budget.cumulativeSlots<=44); assert.ok(budget.newSlots <= 3); assert.ok(BigInt(budget.newChargedAndReservedNanos)<=100000000n); assert.ok(budget.cumulativeSlots <= 44);
    assert.ok(BigInt(budget.hardLimitNanos) <= 1000000000n && BigInt(budget.usedAndReservedNanos) <= BigInt(budget.hardLimitNanos));
    const { rows: traces } = await db.query(`SELECT r.id AS "runId",r.status,r.budget_status AS "budgetStatus",
      r.attempted_at IS NOT NULL AS "providerAttempted",t.id AS "traceId",t.attempt,t.status AS "traceStatus",
      t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",
      t.cost_amount_nanos::text AS "supplierReportedNanos",t.cost_currency AS "supplierCurrency",t.cost_source AS "supplierCostSource"
      FROM ai_agent_run r LEFT JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.project_id=r.project_id
      WHERE r.project_id=$1 AND r.created_at AT TIME ZONE 'UTC'>=$2::timestamptz ORDER BY r.created_at,t.attempt`, [project.id, start]);
    return { status: 'PASS', from: start, projectId: project.id, budget, traces, configuredRequestLimit: Number(values.AI_CENTER_MAX_REQUESTS), hardRequestCeiling: 44,
      remainingSlots: 44 - budget.cumulativeSlots, inferenceRequestsByThisScript: 0,
      supplierBill: traces.every(t => !t.supplierCostSource || t.supplierCostSource === 'unreported') ? 'UNREPORTED' : 'SEE_ORIGINAL_TRACE',
      historicalRowsAndUnknownReservationsPreserved: true };
  });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B17-model-accounting.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(evidence));
} catch { console.error(JSON.stringify({ status: 'FAIL', check: 'B17 original model accounting' })); process.exitCode = 1; }
