// Root-only, exact existing target protection. Never loads or prints credentials.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {withTestDatabase} from './test-database.mjs';
import {loadTestState} from './test-config.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const opening=await withTestDatabase(async(db,identity)=>{
 const {rows:[budget]}=await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos",b.used_nanos::text AS "usedAndReservedNanos",count(q.id)::int AS slots,coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "unsettledNanos" FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id JOIN project_profile p ON p.id=b.project_id WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`);
 const cap=Number(loadTestState().values.AI_CENTER_MAX_REQUESTS);assert.ok(budget.slots<=cap);assert.equal(cap,68);assert.equal(budget.hardLimitNanos,'1000000000');
 const path='apps/api/src/plugins/ai-itrade/trade-news-feed/schema.sql',sql=readFileSync(path,'utf8');
 await db.query('BEGIN');try{await db.query("SELECT pg_advisory_xact_lock(hashtext('itrade-b31-public-news'))");await db.query(sql);await db.query(sql);await db.query('COMMIT');}catch(e){await db.query('ROLLBACK');throw e;}
 return {status:'PASS',at:new Date().toISOString(),identity,budget,cap,newRequestsLimit:3,newInternalNanosLimit:'50000000',schema:path,repeatedDdl:'PASS',target:'127.0.0.1:55440/ai_itrade_test'};
});
const output='.artifacts/itrade-test/B31-opening.json';
if(existsSync(output)){
 const first=JSON.parse(readFileSync(output));assert.equal(first.cap,opening.cap);assert.equal(first.budget.hardLimitNanos,opening.budget.hardLimitNanos);
 console.log(JSON.stringify({...opening,originalOpeningPreserved:true,originalOpeningAt:first.at}));
}else{writeFileSync(output,JSON.stringify(opening,null,2),{mode:0o600,flag:'wx'});console.log(JSON.stringify(opening));}
