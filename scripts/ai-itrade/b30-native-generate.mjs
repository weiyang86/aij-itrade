// Explicit one-shot native business actions. Never invoked by repeatable verification suites.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {createB16RootHttp} from './b16-root-http.mjs';
import {loadTestState} from './test-config.mjs';
const [actionMode,page]=process.argv.slice(2),resume=actionMode.startsWith('read-'),mode=resume?actionMode.slice(5):actionMode;assert.ok(['plan','copy'].includes(mode));assert.match(page,/^[a-f0-9-]{36}$/);
const h=await createB16RootHttp(), cases=JSON.parse(readFileSync('.artifacts/itrade-test/B30-market-cases.json'));
const c=cases.cases[0], enterpriseId=cases.enterpriseId, taskId=c.task.id, base='/client/plugins/ai-itrade/marketing-tasks/'+taskId;
const b=browser(page), intent='.artifacts/itrade-test/B30-native-'+mode+'-intent.json';
const before=(await h.sql(`SELECT count(q.id)::int AS slots,b.used_nanos::text AS nanos FROM ai_evaluation_budget_run b
 LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id JOIN project_profile p ON p.id=b.project_id
 WHERE p.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`)).rows[0];
const opening=JSON.parse(readFileSync('.artifacts/itrade-test/B30-inspect.json')).budget;
assert.ok(before.slots-opening.slots<3);assert.ok(before.slots<Number(loadTestState().values.AI_CENTER_MAX_REQUESTS));
assert.ok(BigInt(before.nanos)-BigInt(opening.usedAndReservedNanos)<50000000n);
const wait=selector=>b.cli(['wait','--page',page,'--selector',selector,'--timeout','40000']);
const url='http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId='+enterpriseId+'&recordId='+taskId;
if(resume){
 assert.equal(JSON.parse(readFileSync(intent)).taskId,taskId);
 b.activate(mode==='plan'?'刷新原请求状态':'刷新生成状态');
}else if(mode==='plan'){
 b.cli(['goto','--page',page,'--url',url]);b.cli(['viewport','--page',page,'--width','1440','--height','1040']);
 wait('[aria-label="生成方案操作指引"]');wait('[aria-label="营销洞察方案工作台"][aria-busy="false"]');
 assert.match(b.evaluate('document.querySelector("#plan-generation-reason").innerText'),/勾选/);
 const source=b.control('checkbox',/可重复使用餐盒.*已批准共享版本/);
 b.cli(['check','--page',page,'--element',source.ref,'--expect-url',source.url]);
 wait('button[aria-describedby="plan-generation-reason"]:not([disabled])');
 assert.match(b.evaluate('document.querySelector("#plan-generation-reason").innerText'),/已具备生成条件/);
}else{
 if(!b.evaluate('!!document.querySelector(\'[aria-label="查看并优化营销页面"]\')?.getClientRects().length')) b.activate(/^(生成内容|进入方案文案步骤)$/,'[aria-label="营销操作"]');
 wait('[aria-label="查看并优化营销页面"]');
 wait('[aria-label="AI 营销文案与结果版本"][aria-busy="false"]');
}
if(!resume){
 const action=b.control('button',mode==='plan'?'生成新方案（可能产生费用）':/^(新生成一份文案|生成营销文案)$/,mode==='copy'?'[aria-label="AI 营销文案与结果版本"]':undefined);
 writeFileSync(intent,JSON.stringify({at:new Date().toISOString(),mode,taskId,before,explicitNativeAction:true,maximumRequests:1}),{flag:'wx',mode:0o600});
 b.cli(['focus','--page',page,'--element',action.ref,'--expect-url',action.url]);
 b.cli(['keypress','--page',page,'--key','Enter','--expect-url',action.url]);
}
wait(mode==='plan'?'[aria-label="方案重点"]':'[aria-label="AI 营销文案与结果版本"] textarea');
const result=await h.http({actor:'clients.author',name:'native_read_'+mode,path:base+(mode==='plan'?'/plans':'/plan-generations')+'?enterpriseId='+enterpriseId});
assert.equal(result.status,200);const row=result.envelope.data.items[0];assert.ok(row);
assert.equal(row.status,'succeeded');assert.ok(row.runId);
const detail=await h.http({actor:'clients.author',name:'native_detail_'+mode,path:base+(mode==='plan'?'/plans/':'/plan-generations/')+(row.planId??row.id)+'?enterpriseId='+enterpriseId});
assert.equal(detail.status,200);
const receipt={status:'PASS',mode,taskId,enterpriseId,page,before,row,detail:detail.envelope.data,fictional:true,originalNativeAction:true,resumedOriginalRequest:resume,at:new Date().toISOString()};
writeFileSync('.artifacts/itrade-test/B30-native-'+mode+'.json',JSON.stringify(receipt,null,2),{mode:0o600});
console.log(JSON.stringify({status:'PASS',mode,taskId,id:row.planId??row.id,runId:row.runId}));
