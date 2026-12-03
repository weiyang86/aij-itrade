// Explicit one-shot synthetic request; never invoked by repeatable verification suites.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {createB16RootHttp} from './b16-root-http.mjs';
import {loadTestState} from './test-config.mjs';
const [page,mode]=process.argv.slice(2);assert.match(page,/^[a-f0-9-]{36}$/);assert.ok(mode===undefined||mode==='--read-result');
const h=await createB16RootHttp(),b=browser(page),taskId='516db87f-ea7f-489a-9073-0ef86cb49e92';
const enterpriseId='25584760-4e63-5b97-ade6-0bfb654f1e75',base='/client/plugins/ai-itrade/marketing-tasks/'+taskId;
const opening=JSON.parse(readFileSync('.artifacts/itrade-test/B32-opening-budget-files.json'));
const before=(await h.sql(`SELECT count(q.id)::int AS slots,b.used_nanos::text AS nanos,b.limit_nanos::text AS limit
 FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
 JOIN project_profile p ON p.id=b.project_id WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`)).rows[0];
if(!mode)assert.equal(before.slots,opening.budget.slots);assert.ok(before.slots<Number(loadTestState().values.AI_CENTER_MAX_REQUESTS));
assert.equal(before.limit,opening.budget.limit);assert.ok(BigInt(before.nanos)+50000000n<=BigInt(before.limit));
assert.match(b.evaluate('location.href'),new RegExp(taskId));
const path='.artifacts/itrade-test/B32-native-plan-intent.json';
if(!mode){
const source=b.control('checkbox','棉麻家居纺织品 · 采购沟通资料（演示） 私有保存版本 · 资料版本 1');
b.cli(['check','--page',page,'--element',source.ref,'--expect-url',source.url]);
const action=b.control('button','生成新方案（可能产生费用）');
assert.match(b.evaluate('document.querySelector("#plan-generation-reason").innerText'),/已具备生成条件/);
writeFileSync(path,JSON.stringify({at:new Date().toISOString(),taskId,enterpriseId,before,maximumRequests:1,synthetic:true,action:'native original plan submit'},null,2),{flag:'wx',mode:0o600});
b.cli(['focus','--page',page,'--element',action.ref,'--expect-url',action.url]);
b.cli(['keypress','--page',page,'--key','Enter','--expect-url',action.url]);
}else assert.equal(JSON.parse(readFileSync(path)).taskId,taskId);
// Wait for DOM content only. The page itself performs the original bound-Run reconciliation.
b.cli(['wait','--page',page,'--selector','[aria-label="方案重点"]','--timeout','40000']);
const result=await h.http({actor:'clients.author',name:'B32_native_plan_read',path:base+'/plans?enterpriseId='+enterpriseId});
assert.equal(result.status,200);const row=result.envelope.data.items[0];assert.equal(row.status,'succeeded');assert.ok(row.runId);
const detail=await h.http({actor:'clients.author',name:'B32_native_plan_detail',path:base+'/plans/'+row.planId+'?enterpriseId='+enterpriseId});
assert.equal(detail.status,200);
const requests=b.cli(['exec','--page',page,'--command','network requests']).requests.map(r=>({method:r.method,path:new URL(r.url).pathname,status:r.status}));
const submits=requests.filter(r=>r.method==='POST'&&r.path==='/api'+base+'/plans');
assert.equal(submits.length,1);assert.ok(requests.some(r=>r.method==='POST'&&r.path.endsWith('/plans/'+row.planId+'/refresh')));
writeFileSync('.artifacts/itrade-test/B32-native-plan.json',JSON.stringify({status:'PASS',at:new Date().toISOString(),taskId,enterpriseId,page,before,row,detail:detail.envelope.data,
 requests,automaticOriginalRunReconciliation:true,newModelRequests:1,synthetic:true,
 browserWaitLimitExceeded:!!mode,providerCompletionObservedWithoutManualRefresh:true},null,2),{mode:0o600});
console.log({status:'PASS',planId:row.planId,runId:row.runId,automaticOriginalRunReconciliation:true});
