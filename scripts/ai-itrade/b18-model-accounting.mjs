// Read-only comparison with the original B17 budget and Run/Trace owners. No inference.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const start = '2026-12-01T01:26:11Z';
const baseline = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B17-final.json'), 'utf8')).model;
const { values } = loadTestState();
assert.equal(Number(values.AI_CENTER_MAX_REQUESTS), 44);
const evidence = await withTestDatabase(async db => {
  const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
  assert.ok(project);
  const { rows: [budget] } = await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos", b.used_nanos::text AS "usedAndReservedNanos",
    count(q.id)::int AS "cumulativeSlots", count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS "newSlots",
    coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "allUnsettledReservationNanos"
    FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
    WHERE b.project_id=$1 AND b.run_key='application:2026-11' GROUP BY b.id`, [project.id, start]);
  const { rows: [runs] } = await db.query(`SELECT count(*)::int AS total FROM ai_agent_run
    WHERE project_id=$1 AND created_at AT TIME ZONE 'UTC'>=$2::timestamptz`, [project.id, start]);
  for (const key of ['hardLimitNanos', 'usedAndReservedNanos', 'cumulativeSlots', 'allUnsettledReservationNanos'])
    assert.equal(budget[key], baseline.budget[key], 'Original budget history retained: ' + key);
  assert.equal(budget.newSlots, 0); assert.equal(runs.total, 0);
  return { status: 'PASS', batch: 'B18', from: start, projectId: project.id, budget,
    configuredRequestLimit: 44, newRuns: runs.total, newModelRequests: 0, newFeesNanos: '0',
    originalHistoryUnknownAndReservationsPreserved: true, supplierBill: 'UNREPORTED', readOnly: true };
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B18-model-accounting.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify(evidence));
