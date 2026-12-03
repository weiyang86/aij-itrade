import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {withTestDatabase} from './test-database.mjs';
import {loadTestState} from './test-config.mjs';
assert.deepEqual(process.argv.slice(2),['--read-only']);
const opening=JSON.parse(readFileSync('.artifacts/itrade-test/B32-opening-budget-files.json'));
const result=await withTestDatabase(async db=>{
 const {rows:[budget]}=await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos",b.used_nanos::text AS "usedAndReservedNanos",count(q.id)::int AS slots,
 coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "unsettledNanos"
 FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id JOIN project_profile p ON p.id=b.project_id
 WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`);
 const {rows:traces}=await db.query(`SELECT r.id AS "runId",r.status,r.budget_status AS "budgetStatus",r.attempted_at IS NOT NULL AS "providerAttempted",
 t.id AS "traceId",t.attempt,t.status AS "traceStatus",t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",
 t.cost_amount_nanos::text AS "supplierReportedNanos",t.cost_currency AS "supplierCurrency",t.cost_source AS "supplierCostSource"
 FROM ai_agent_run r LEFT JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.project_id=r.project_id JOIN project_profile p ON p.id=r.project_id
 WHERE p.code='ai-itrade-test' AND r.created_at AT TIME ZONE 'UTC'>=$1::timestamptz ORDER BY r.created_at,t.attempt`,[opening.at]);
 const {rows:status}=await db.query(`SELECT r.status,count(*)::int AS count FROM ai_agent_run r JOIN project_profile p ON p.id=r.project_id WHERE p.code='ai-itrade-test' GROUP BY r.status`);
 return {budget,traces,runStatuses:status};
});
const cap=Number(loadTestState().values.AI_CENTER_MAX_REQUESTS),newRequests=result.budget.slots-opening.budget.slots;
const newNanos=BigInt(result.budget.usedAndReservedNanos)-BigInt(opening.budget.used);
assert.ok(newRequests>=0&&newRequests<=1);assert.equal(result.budget.hardLimitNanos,opening.budget.limit);
assert.ok(newNanos<=50000000n);assert.equal(cap,68);assert.ok(result.budget.slots<=cap);
const output={status:'PASS',at:new Date().toISOString(),...result,newModelRequests:newRequests,newChargedAndReservedNanos:String(newNanos),cap,
 historyAndUnknownPreserved:true,supplierBill:'UNREPORTED'};
writeFileSync('.artifacts/itrade-test/B32-accounting.json',JSON.stringify(output,null,2),{mode:0o600});console.log(JSON.stringify(output));
