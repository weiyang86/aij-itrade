// Root-only read of actual authorization and budget; never prints sessions or credentials.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createB16RootHttp} from './b16-root-http.mjs';
import {loadTestState} from './test-config.mjs';
const h=await createB16RootHttp(), enterpriseId=h.fixture.enterprises.a.id;
const result={at:new Date().toISOString(),enterpriseId,contexts:{}};
for(const actor of ['clients.author','clients.applicant']){
 const r=await h.http({actor,name:'scope_'+actor.split('.')[1],path:'/client/plugins/ai-itrade/enterprise-context?enterpriseId='+enterpriseId});
 result.contexts[actor]={status:r.status,data:r.envelope.data};
}
result.budget=(await h.sql(`SELECT b.limit_nanos::text AS "hardLimitNanos", b.used_nanos::text AS "usedAndReservedNanos", count(q.id)::int AS slots,
 coalesce(sum(q.charged_nanos) FILTER(WHERE q.status='reserved'),0)::text AS "unsettledNanos"
 FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id JOIN project_profile p ON p.id=b.project_id
 WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`)).rows[0];
result.cap=Number(loadTestState().values.AI_CENTER_MAX_REQUESTS);
writeFileSync('.artifacts/itrade-test/B30-inspect.json',JSON.stringify(result,null,2),{mode:0o600});
assert.ok(result.budget.slots<=result.cap);
console.log(JSON.stringify({at:result.at,enterpriseId,budget:result.budget,cap:result.cap,actors:Object.fromEntries(Object.entries(result.contexts).map(([k,v])=>[k,{status:v.status,permissions:v.data?.host?.permissions}]))}));
