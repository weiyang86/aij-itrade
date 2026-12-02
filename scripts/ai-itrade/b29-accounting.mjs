// Original application budget read only; never release or adjust reservations.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {withTestDatabase} from './test-database.mjs';
import {loadTestState} from './test-config.mjs';
assert.deepEqual(process.argv.slice(2),['--read-only']);
const previous=JSON.parse(readFileSync('.artifacts/itrade-test/B28-accounting.json'));
const from=statSync('.artifacts/itrade-test/B29-orca-status.json').birthtime.toISOString();
const budget=await withTestDatabase(async db=>{
 const {rows:[row]}=await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos", b.used_nanos::text AS "usedAndReservedNanos",
 count(q.id)::int AS "cumulativeSlots", count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$1::timestamptz)::int AS "newSlots",
 coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "allUnsettledReservationNanos"
 FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
 JOIN project_profile p ON p.id=b.project_id WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`,[from]);return row;
});
assert.equal(budget.newSlots,0);
assert.equal(budget.hardLimitNanos,previous.budget.hardLimitNanos);
assert.ok(budget.cumulativeSlots>=previous.budget.cumulativeSlots,'Never clear historical slots');
const cap=Number(loadTestState().values.AI_CENTER_MAX_REQUESTS);assert.equal(cap,68);
const result={status:'PASS',from,newModelRequests:0,newFeesNanos:'0',budget,configuredRequestLimit:cap,historyPreserved:true,supplierBill:'UNREPORTED',previousBatchReference:previous.budget,
 note:'B28 is a historical reference. Original reservation timestamps show zero new slots since the first B29 orchestration receipt; pre-B29 use is reported as actual, never rewritten.',at:new Date().toISOString()};
writeFileSync('.artifacts/itrade-test/B29-accounting.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result));
