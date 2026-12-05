import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadTestState } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";

const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.ok(["opening", "current"].includes(action));
const { values } = loadTestState();
assert.equal(values.AI_CENTER_MAX_REQUESTS, "68");
const evidence = await withTestDatabase(async database => {
  await database.query("BEGIN READ ONLY");
  try {
    const { rows: [budget] } = await database.query(`SELECT b.id,b.project_id AS "projectId",
      b.run_key AS "runKey",b.limit_nanos::text AS "limitNanos",b.used_nanos::text AS "usedNanos",
      count(reservation.id)::int AS slots,
      coalesce(sum(reservation.charged_nanos) FILTER(WHERE reservation.status='reserved'),0)::text AS "reservedNanos"
      FROM public.ai_evaluation_budget_run b JOIN public.project_profile project ON project.id=b.project_id
      LEFT JOIN public.ai_evaluation_budget_reservation reservation ON reservation.run_id=b.id
      WHERE project.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`);
    assert.ok(budget);
    assert.equal(budget.limitNanos, "1000000000");
    assert.ok(budget.slots <= 68);
    assert.ok(BigInt(budget.usedNanos) <= BigInt(budget.limitNanos));
    const { rows: reservations } = await database.query(`SELECT id,status,charged_nanos::text AS "chargedNanos"
      FROM public.ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id`, [budget.id]);
    const { rows: runs } = await database.query(`SELECT run.id,run.agent_code AS "agentCode",run.status,
      run.attempted_at IS NOT NULL AS "providerAttempted",run.budget_status AS "budgetStatus",
      count(trace.id)::int AS traces
      FROM public.ai_agent_run run LEFT JOIN public.ai_execution_trace trace ON trace.job_id=run.job_id AND trace.project_id=run.project_id
      WHERE run.project_id=$1 GROUP BY run.id ORDER BY run.id`, [budget.projectId]);
    const { rows: periods } = await database.query(`SELECT run_key AS "runKey",limit_nanos::text AS "limitNanos"
      FROM public.ai_evaluation_budget_run WHERE project_id=$1 ORDER BY run_key`, [budget.projectId]);
    await database.query("COMMIT");
    return { status: "PASS", observedAt: new Date().toISOString(), database: "127.0.0.1:55440/ai_itrade_test",
      hardRequestCeiling: 68, remainingSlots: 68 - budget.slots, budget, reservations, runs, periods,
      requestsByThisScript: 0, readonly: true };
  } catch (error) {
    await database.query("ROLLBACK");
    throw error;
  }
});
const openingPath = ".artifacts/itrade-test/B35/model-opening.json";
if (action === "opening" && !existsSync(openingPath)) {
  writeFileSync(openingPath, JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600, flag: "wx" });
}
assert.ok(existsSync(openingPath), "Record the original opening accounting first");
const opening = JSON.parse(readFileSync(openingPath, "utf8"));
assert.equal(evidence.budget.id, opening.budget.id);
assert.deepEqual(evidence.periods, opening.periods, "No new budget period or changed ceiling");
for (const original of opening.reservations) {
  const current = evidence.reservations.find(reservation => reservation.id === original.id);
  assert.ok(current, "Original reservation retained");
  if (original.status === "reserved") assert.ok(BigInt(current.chargedNanos) > 0n, "Unknown cost cannot become zero");
}
for (const original of opening.runs) assert.ok(evidence.runs.some(run => run.id === original.id), "Original Run history retained");
const result = { ...evidence, newSlots: evidence.budget.slots - opening.budget.slots,
  newRuns: evidence.runs.filter(run => !opening.runs.some(original => original.id === run.id)) };
if (action === "current") writeFileSync(".artifacts/itrade-test/B35/model-current.json", JSON.stringify(result, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, database: result.database, budget: result.budget,
  remainingSlots: result.remainingSlots, newSlots: result.newSlots, newRuns: result.newRuns.length,
  originalUnknownRuns: opening.runs.filter(run => run.status === "unknown").length,
  requestsByThisScript: 0 }));
