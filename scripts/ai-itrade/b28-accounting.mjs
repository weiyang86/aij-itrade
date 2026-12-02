// Read only through the original target guard; do not adjust caps or release reservations.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { withTestDatabase } from './test-database.mjs';
import { loadTestState } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const previous = JSON.parse(readFileSync('.artifacts/itrade-test/B27-accounting.json', 'utf8'));
const budget = await withTestDatabase(async db => {
  const { rows: [row] } = await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos", b.used_nanos::text AS "usedAndReservedNanos",
    count(q.id)::int AS "cumulativeSlots", count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$1::timestamptz)::int AS "newSlots",
    coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "allUnsettledReservationNanos"
    FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
    JOIN project_profile p ON p.id=b.project_id WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`, ['2026-12-02T13:26:20Z']);
  return row;
});
assert.equal(budget.newSlots, 0);
for (const key of ['hardLimitNanos', 'usedAndReservedNanos', 'cumulativeSlots', 'allUnsettledReservationNanos']) assert.equal(budget[key], previous.budget[key]);
const configuredRequestLimit = Number(loadTestState().values.AI_CENTER_MAX_REQUESTS); assert.equal(configuredRequestLimit, 68);
const evidence = { status: 'PASS', newModelRequests: 0, budget, configuredRequestLimit, historyPreserved: true,
  supplierBill: 'UNREPORTED; see original Run/Trace', newFeesNanos: '0', at: new Date().toISOString() };
writeFileSync('.artifacts/itrade-test/B28-accounting.json', JSON.stringify(evidence, null, 2), { mode: 0o600 }); console.log(JSON.stringify(evidence));
