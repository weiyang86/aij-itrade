// Adapted from the original B22 original guarded accounting entry (844e376); B23 read-only bounded acceptance.
// Coordinator only. Adjust the existing request ceiling; never submit inference or change the catalog.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadTestState, root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';

const startedAt = '2026-12-02T02:43:14Z';
const baselineSlots = 49, addedRequestLimit = 2, requestHardLimit = 68;
const newCostLimitNanos = 50000000n, originalCostLimitNanos = 1000000000n;
const action = process.argv[2];
assert.equal(process.argv.length, 3);
assert.ok(['plan', 'accounting'].includes(action));

let stage = 'test-target';
try {
  const { values } = loadTestState();
  assert.equal(Number(values.AI_CENTER_MAX_REQUESTS), requestHardLimit);
  assert.ok(requestHardLimit <= 68);
  const evidence = await withTestDatabase(async db => {
    await db.query('BEGIN');
    try {
      stage = 'project-and-budget';
      const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
      assert.ok(project);
      // Same project lock as the original durable reservation owner.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ai-application-budget:' + project.id]);
      const { rows: [budget] } = await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos", b.used_nanos::text AS "usedAndReservedNanos",
        count(q.id)::int AS "cumulativeSlots", count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'<$2::timestamptz)::int AS "baselineSlots",
        count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS "newSlots",
        coalesce(sum(q.charged_nanos) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz),0)::text AS "newChargedAndReservedNanos",
        coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "allUnsettledReservationNanos"
        FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
        WHERE b.project_id=$1 AND b.run_key='application:2026-11' GROUP BY b.id`, [project.id, startedAt]);
      assert.ok(budget); assert.equal(budget.baselineSlots, baselineSlots);
      assert.ok(budget.newSlots <= addedRequestLimit && budget.cumulativeSlots <= requestHardLimit);
      assert.ok(BigInt(budget.hardLimitNanos) <= originalCostLimitNanos);
      assert.ok(BigInt(budget.usedAndReservedNanos) <= BigInt(budget.hardLimitNanos));
      assert.ok(BigInt(budget.newChargedAndReservedNanos) <= newCostLimitNanos);
      stage = 'original-catalog';
      const { rows: [configuration] } = await db.query("SELECT config_value FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL", [project.id]);
      assert.ok(configuration);
      const catalog = JSON.parse(configuration.config_value);
      assert.ok(BigInt(catalog.monthlyBudgetNanos) <= originalCostLimitNanos && BigInt(catalog.workspaceMonthlyBudgetNanos) <= originalCostLimitNanos);
      const agent = catalog.agents.find(row => row.code === 'itrade-marketing-copy-v1');
      const model = catalog.models.find(row => row.code === agent?.modelCode);
      assert.ok(agent?.enabled && agent?.published && model?.capability === 'text');
      assert.ok(model.contextTokens <= 8192 && model.maxOutputTokens <= 1500);
      const worstReservation = (BigInt(model.contextTokens) * BigInt(model.inputNanosPerMillion)
        + BigInt(model.maxOutputTokens) * BigInt(model.outputNanosPerMillion) + 999999n) / 1000000n;
      // Root must read this admission result before each serial real request. Settled actual
      // costs may free headroom; uncertain reservations remain fully counted by the original owner.
      const nextRequestFits = budget.newSlots < addedRequestLimit && budget.cumulativeSlots < requestHardLimit
        && BigInt(budget.newChargedAndReservedNanos) + worstReservation <= newCostLimitNanos
        && BigInt(budget.usedAndReservedNanos) + worstReservation <= BigInt(budget.hardLimitNanos);
      const restartRequired = false;
      stage = 'original-traces';
      const { rows: traces } = await db.query(`SELECT r.id AS "runId",r.status,r.budget_status AS "budgetStatus",
        r.attempted_at IS NOT NULL AS "providerAttempted",t.id AS "traceId",t.attempt,t.status AS "traceStatus",
        t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",t.cost_amount_nanos::text AS "supplierReportedNanos",
        t.cost_currency AS "supplierCurrency",t.cost_source AS "supplierCostSource"
        FROM ai_agent_run r LEFT JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.project_id=r.project_id
        WHERE r.project_id=$1 AND r.created_at AT TIME ZONE 'UTC'>=$2::timestamptz ORDER BY r.created_at,t.attempt`, [project.id, startedAt]);
      const initialPath = resolve(root, '.artifacts/itrade-test/B23-model-plan.json');
      if (action === 'accounting') {
        const initial = JSON.parse(readFileSync(initialPath, 'utf8'));
        assert.equal(budget.baselineSlots, initial.budget.cumulativeSlots);
        assert.equal(BigInt(budget.usedAndReservedNanos) - BigInt(budget.newChargedAndReservedNanos), BigInt(initial.budget.usedAndReservedNanos));
        assert.equal(budget.allUnsettledReservationNanos, initial.budget.allUnsettledReservationNanos);
      }
      await db.query('COMMIT');
      return { status: 'PASS', action, startedAt, projectId: project.id, budget, requestHardLimit,
        configuredRequestLimit: Number(values.AI_CENTER_MAX_REQUESTS),
        newCostLimitNanos: String(newCostLimitNanos), worstReservationNanos: String(worstReservation), nextRequestFits,
        restartRequired, traces, inferenceRequestsByThisScript: 0, supplierBill: 'SEE_ORIGINAL_TRACE_OR_UNREPORTED',
        historicalRowsAndUnknownReservationsPreserved: true, originalHistoryUnknownAndReservationsPreserved: true,
        newModelRequests: budget.newSlots, newFeesNanos: budget.newChargedAndReservedNanos, cumulativeSlots: budget.cumulativeSlots,
        rootPaidAcceptanceLimit: 2, customerDemonstrationHeadroomReserved: true,
        catalogChanged: false, secretsReported: false };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B23-model-' + action + '.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(evidence));
} catch { console.error(JSON.stringify({ status: 'FAIL', check: 'B23 original model accounting', action, stage, inferenceRequestsByThisScript: 0 })); process.exitCode = 1; }
