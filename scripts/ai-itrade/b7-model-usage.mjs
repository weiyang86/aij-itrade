// Read-only summary of the existing AI owner; no new ledger or provider request.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { modelPolicy } from './model-test-configuration.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const runs = await withTestDatabase(async db => (await db.query(`
  SELECT r.id,r.project_id AS "projectId",r.status,r.attempted_at AT TIME ZONE 'UTC' AS "attemptedAt",
    t.id AS "traceId",t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",
    t.cost_source AS "costSource",t.cost_amount_nanos::text AS "providerReportedCostNanos",
    t.cost_currency AS "providerReportedCurrency",
    r.snapshot->'model'->>'inputNanosPerMillion' AS "inputNanosPerMillion",
    r.snapshot->'model'->>'outputNanosPerMillion' AS "outputNanosPerMillion",
    q.charged_nanos::text AS "internalConservativeChargeNanos",q.status AS "reservationStatus"
  FROM ai_agent_run r LEFT JOIN ai_execution_trace t ON t.project_id=r.project_id AND t.job_id=r.job_id
    JOIN ai_evaluation_budget_reservation q ON q.id=r.id
  WHERE r.agent_code='itrade-marketing-copy-v1'
    AND r.project_id=(SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL)
  ORDER BY r.created_at,r.id
`)).rows);
assert.ok(runs.length > 0 && runs.length <= 20);
assert.equal(new Set(runs.map(x => x.projectId)).size, 1);
const attempted = runs.filter(x => x.attemptedAt), successful = runs.filter(x => x.status === 'succeeded');
assert.ok(runs.every(x => x.inputNanosPerMillion === modelPolicy.inputNanosPerMillion && x.outputNanosPerMillion === modelPolicy.outputNanosPerMillion));
const nanos = runs.reduce((sum, row) => sum + BigInt(row.internalConservativeChargeNanos ?? '0'), 0n);
assert.ok(nanos <= 1000000000n);
const report = { status: 'PASS', source: 'original ai_agent_run / ai_execution_trace / ai_evaluation_budget_reservation',
  actualProviderAttempts: attempted.length, successfulRuns: successful.length,
  reservationSlotsConsumed: runs.length, requestHardLimit: 20, projectBudgetHardLimitCny: 1,
  accountingCurrency: modelPolicy.currency, priceSource: modelPolicy.priceSource,
  internalConservativeChargeNanos: String(nanos), internalConservativeChargeCny: Number(nanos) / 1e9,
  promptTokens: attempted.reduce((sum, x) => sum + (x.promptTokens ?? 0), 0), completionTokens: attempted.reduce((sum, x) => sum + (x.completionTokens ?? 0), 0),
  supplierMoneyReported: attempted.every(x => x.providerReportedCostNanos !== null),
  actualSupplierFee: attempted.every(x => x.providerReportedCostNanos !== null) ? 'See original trace currencies and amounts; no conversion invented' : 'UNREPORTED; internal conservative charge is not a supplier bill',
  runs, observedAt: new Date().toISOString() };
writeFileSync(resolve(root, '.artifacts/itrade-test/B7-model-usage.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ ...report, runs: undefined }));
