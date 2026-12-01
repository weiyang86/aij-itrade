// Original ledger/Run/Trace only. Read-only; no reconciliation or provider IO.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const before = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B20-model-start.json'), 'utf8'));
const { values } = loadTestState(); assert.equal(values.AI_CENTER_MAX_REQUESTS, '44');
const result = await withTestDatabase(async db => {
  const project = (await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL")).rows[0];
  const budgets = (await db.query("SELECT b.id,b.run_key,b.limit_nanos::text,b.used_nanos::text,count(q.id)::int AS slots, coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz),0)::text AS old_charged, count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz)::int AS old_slots, coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS unsettled, coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved' AND q.created_at AT TIME ZONE 'UTC'<$2::timestamptz),0)::text AS old_unsettled FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id WHERE b.project_id=$1 AND b.kind='application' GROUP BY b.id", [project.id, before.from])).rows;
  assert.equal(budgets.length, 1); const budget = budgets[0], baseline = before.budgets[0];
  assert.equal(budget.run_key, baseline.run_key); assert.equal(budget.limit_nanos, baseline.limit_nanos);
  assert.equal(budget.old_slots, baseline.slots); assert.equal(budget.old_charged, baseline.used_nanos); assert.equal(budget.old_unsettled, baseline.reserved);
  const runs = (await db.query("SELECT r.id,r.agent_code,r.status,r.failure_code,r.job_id,r.estimated_cost_nanos::text,r.budget_status, t.id AS trace_id,t.status AS trace_status,t.prompt_tokens,t.completion_tokens,t.cost_amount_nanos::text,t.cost_currency,t.cost_source, p.id AS plan_id,p.status AS business_status,p.failure AS business_failure,p.result_revision,p.prompt_version FROM ai_agent_run r LEFT JOIN ai_execution_trace t ON t.job_id=r.job_id LEFT JOIN ai_itrade_marketing_plan p ON p.ai_run_id=r.id WHERE r.project_id=$1 AND r.created_at AT TIME ZONE 'UTC'>=$2::timestamptz ORDER BY r.created_at", [project.id, before.from])).rows;
  const newRequests = budget.slots - baseline.slots, fees = BigInt(budget.used_nanos) - BigInt(baseline.used_nanos);
  assert.equal(newRequests, 2); assert.equal(runs.length, 2); assert.ok(fees >= 0n && fees <= 50000000n);
  assert.ok(budget.slots <= 44 && BigInt(budget.used_nanos) <= 1000000000n);
  assert.ok(runs.every(r => r.agent_code === 'itrade-marketing-plan-v1' && r.status === 'succeeded' && r.trace_status === 'succeeded' && r.trace_id));
  assert.equal(runs[0].business_status, 'failed'); assert.equal(runs[0].business_failure, 'MODEL_OUTPUT_INVALID'); assert.equal(runs[0].result_revision, 0);
  assert.equal(runs[1].business_status, 'succeeded'); assert.ok(runs[1].result_revision >= 2);
  return { status: 'PASS', batch: 'B20', readOnly: true, observedAt: new Date().toISOString(), from: before.from,
    budget: { id: budget.id, runKey: budget.run_key, hardLimitNanos: budget.limit_nanos, usedAndReservedNanos: budget.used_nanos,
      cumulativeSlots: budget.slots, oldSlots: budget.old_slots, allUnsettledReservationNanos: budget.unsettled },
    newModelRequests: newRequests, newFeesNanos: fees.toString(), runs,
    tokens: { input: runs.reduce((n, r) => n + r.prompt_tokens, 0), output: runs.reduce((n, r) => n + r.completion_tokens, 0) },
    originalHistoryUnknownAndReservationsPreserved: true, supplierBill: 'UNREPORTED',
    qualification: 'Internal conservative estimate/reservation is not a provider invoice; first raw output was rejected by unchanged strict business schema.' };
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B20-model-accounting.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
