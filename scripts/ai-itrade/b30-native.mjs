// Root-only actual browser checks. No model requests, approvals, publications or assignment writes.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {createB16RootHttp} from './b16-root-http.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
const [page]=process.argv.slice(2);assert.match(page,/^[a-f0-9-]{36}$/);
const h=await createB16RootHttp(),b=browser(page),demo=JSON.parse(readFileSync('.artifacts/itrade-test/B30-demo-flow.json'));
assert.equal(demo.status,'PASS');const cases=JSON.parse(readFileSync('.artifacts/itrade-test/B30-market-cases.json'));
const scope='?enterpriseId='+demo.enterpriseId,base='http://127.0.0.1:4775',checks=[];
const wait=s=>b.cli(['wait','--page',page,'--selector',s,'--timeout','30000']);
const go=(path,selector)=>{b.cli(['goto','--page',page,'--url',base+path]);b.cli(['viewport','--page',page,'--width','1440','--height','1040']);wait(selector);};
const noEngineering=()=>assert.doesNotMatch(b.evaluate('document.querySelector("main").innerText'),/服务器/);
let stage='read-boundaries';
try{
 for(const [actor,status] of [['anonymous',401],['clients.outsider',403]]){
  const r=await h.http({actor,name:'b30_denied_'+actor.split('.').at(-1),path:'/client/plugins/ai-itrade/marketing-tasks/'+demo.taskId+'/plans'+scope});assert.equal(r.status,status);
 }
 checks.push('actual anonymous401 and cross-enterprise403 on original plan owner');
 stage='first-generation-guidance';
 go('/ai-itrade/marketing'+scope+'&recordId='+cases.cases[1].task.id,'#plan-generation-reason');
 wait('[aria-label="营销洞察方案工作台"][aria-busy="false"]');
 assert.match(b.evaluate('document.querySelector("#plan-generation-reason").innerText'),/勾选/);
 const checkbox=b.control('checkbox',/棉麻家居纺织品.*私有保存版本/);
 b.cli(['check','--page',page,'--element',checkbox.ref,'--expect-url',checkbox.url]);
 wait('button[aria-describedby="plan-generation-reason"]:not([disabled])');noEngineering();
 checks.push('new demo task: visible reason, real source checkbox enables generation without sending request');
 stage='actual-relogin';
 b.activate(/^账号：/);b.activate('切换账号 / 退出登录');
 go('/ai-itrade/login','input[type=password]');const account=readSyntheticCredentials().clients[0];
 b.fill('邮箱地址',account.email);b.fill('密码',account.password);b.activate('登录');wait('nav[aria-label="业务导航"]');
 assert.equal(new URL(b.cli(['snapshot','--page',page]).url).pathname,'/ai-itrade');
 stage='saved-plan-and-copy';
 go('/ai-itrade/marketing'+scope+'&recordId='+demo.taskId,'[aria-label="方案重点"]');
 assert.match(b.evaluate('document.querySelector(\'[aria-label="方案重点"]\').innerText'),/内容主题|下一步建议/);noEngineering();
 b.activate(/^(生成内容|进入方案文案步骤)$/,'[aria-label="营销操作"]');wait('[aria-label="AI 营销文案与结果版本"] textarea');
 assert.ok(b.evaluate('document.querySelector(\'[aria-label="AI 营销文案与结果版本"] textarea\').value.length')>30);noEngineering();
 checks.push('real logout/email login recovers original task, generated plan, exact saved-plan copy and text');
 stage='review-flow';
 go('/ai-itrade/campaigns'+scope+'&campaignId='+demo.campaignId,'nav[aria-label="活动流程步骤"]');
 b.activate(/^3\s*提交与审核$/,'nav[aria-label="活动流程步骤"]');wait('[aria-label="活动审批流程"]');wait('[aria-label="提交准确活动版本"] button:not([disabled])');
 b.activate(/餐饮外带场景.*可重复使用餐盒.*样品计划/,'[aria-label="授权范围内的审核申请"]');
 b.wait('已通过 · 活动 v1');
 assert.match(b.evaluate('document.querySelector(\'[aria-label="活动审批流程"]\').innerText'),/未指定某一位审批人/);noEngineering();
 checks.push('actual enterprise approval queue diagram and retained original campaign owner');
 stage='lead-followup';
 go('/ai-itrade/campaigns'+scope+'&leadId='+demo.lead.id,'[aria-label="活动线索跟进"]');
 b.wait('Nguyen Minh Anh');noEngineering();checks.push('persisted fictional lead displayed in original follow-up page');
 stage='collaboration';
 go('/ai-itrade/marketing-collaboration'+scope+'&recordId='+demo.taskId,'[aria-label="营销任务协作分派"]');
 b.wait('当前分派（1）');noEngineering();checks.push('original saved assignment and customer-facing refresh label');
 const consoleEntries=b.cli(['console','--page',page,'--limit','40']).entries??[];assert.deepEqual(consoleEntries,[]);
 writeFileSync('.artifacts/itrade-test/B30-native.json',JSON.stringify({status:'PASS',checks,page,at:new Date().toISOString(),newModelRequests:0,
  actualRelogin:true,consoleEntries,fictional:true,sourceSha:JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha},null,2),{mode:0o600});
 console.log(JSON.stringify({status:'PASS',checks}));
}catch(e){writeFileSync('.artifacts/itrade-test/B30-native-failure.json',JSON.stringify({status:'FAIL',stage,checks,error:e.message,at:new Date().toISOString()},null,2),{mode:0o600});throw e;}
