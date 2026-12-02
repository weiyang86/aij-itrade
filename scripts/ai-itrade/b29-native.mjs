// Native presentation acceptance only: never save, generate, approve, publish or assign.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {withTestDatabase} from './test-database.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
const resume=process.argv[2]==='--resume-admin';
assert.deepEqual(process.argv.slice(2),[resume?'--resume-admin':'--execute']);
await withTestDatabase(async()=>{});
const page='45ad3d2b-67fa-4c86-9d22-0949b7bc2efb',b=browser(page),base='http://127.0.0.1:4775';
const enterpriseId='25584760-4e63-5b97-ade6-0bfb654f1e75',recordId='53c88b10-1c8c-4098-a25b-eb85a567e11c';
const copy=JSON.parse(readFileSync('.artifacts/itrade-test/B22-native-copy.json')),checks=[];
if(resume){const prior=JSON.parse(readFileSync('.artifacts/itrade-test/B29-native-attempt5.json'));assert.equal(prior.checks.length,4);assert.equal(prior.businessWrites,0);checks.push(...prior.checks);}
const wait=selector=>b.cli(['wait','--page',page,'--selector',selector,'--timeout','15000']);
// Native keyboard activation also verifies access for controls below the fold.
const click=(role,name,selector)=>{const e=b.control(role,name,selector);b.cli(['focus','--page',page,'--element',e.ref,'--expect-url',e.url]);return b.cli(['keypress','--page',page,'--key','Enter','--expect-url',e.url]);};
const go=(path,selector)=>{b.cli(['goto','--page',page,'--url',base+path]);b.cli(['viewport','--page',page,'--width','1440','--height','1040']);wait(selector);b.evaluate('document.fonts.ready.then(()=>true)');};
const settleDrawer=()=>b.evaluate('Promise.race([Promise.allSettled(document.getAnimations().filter(a=>a.effect?.target?.closest?.(".ant-drawer")).map(a=>a.finished)),new Promise(r=>setTimeout(r,450))]).then(()=>true)');
const close=()=>{settleDrawer();click('button',/^(Close|关闭|关\s*闭)$/,'.ant-drawer-open');settleDrawer();};
const pass=value=>{checks.push(value);console.log(value);};
let result;
try{
 if(!resume){
 go('/ai-itrade/marketing?enterpriseId='+enterpriseId+'&recordId='+recordId,'[aria-label="已保存营销任务"] select:not([disabled])');
 b.wait('营销洞察方案');assert.equal(b.evaluate('document.querySelector(\'[aria-label="已保存营销任务"] select\').value'),recordId);
 assert.doesNotMatch(b.evaluate('document.querySelector(\'[class*="brand"] small\')?.textContent??""'),/验收/);
 assert.equal(b.evaluate('!![...document.querySelectorAll("details")].find(e=>e.querySelector("summary")?.textContent.includes("查看依据与编辑完整方案"))?.open'),false);
 click('button',/^1\s*填写信息/,'nav[aria-label="营销步骤"]');
 wait('input[placeholder="请输入主打产品"]');
 const original=b.evaluate('document.querySelector(\'input[placeholder="请输入主打产品"]\').value');
 b.fill('主打产品','B29 临时界面输入（不保存）');
 click('button','任务历史与导出');wait('.ant-drawer-open [role=dialog]');b.wait('保存版本与快照导出');close();
 assert.equal(b.evaluate('document.querySelector(\'input[placeholder="请输入主打产品"]\').value'),'B29 临时界面输入（不保存）');
 click('button','文案历史');wait('.ant-drawer-open [role=dialog]');b.wait('文案历史 · 编辑、比较与导出');close();
 assert.equal(b.evaluate('document.querySelector(\'input[placeholder="请输入主打产品"]\').value'),'B29 临时界面输入（不保存）');
 pass('native-history-and-copy-drawers-preserve-unsaved-main-editor-without-a-save');
 b.cli(['reload','--page',page]);wait('[aria-label="已保存营销任务"] select:not([disabled])');b.wait('营销洞察方案');
 click('button',/^1\s*填写信息/,'nav[aria-label="营销步骤"]');wait('input[placeholder="请输入主打产品"]');assert.equal(b.evaluate('document.querySelector(\'input[placeholder="请输入主打产品"]\').value'),original);
 // Read a real visible old task option; selecting it still uses the original reauthorizing API.
 const old=b.evaluate('[...document.querySelector(\'[aria-label="已保存营销任务"] select\').options].find(o=>o.textContent.startsWith("B18_")&&o.textContent.includes("版本 2"))?.value');
 assert.ok(old);b.select('已保存营销任务',old);
 if(b.evaluate('[...document.querySelectorAll("button")].some(e=>e.getClientRects().length&&e.textContent==="放弃未保存输入并继续")'))click('button','放弃未保存输入并继续');
 b.wait('已恢复服务器保存版本 2');
 wait('#marketing-generation-reason');
 assert.match(b.evaluate('document.querySelector("#marketing-generation-reason").innerText'),/载入|任务输入|未保存|正在/);
 pass('native-disabled-content-navigation-has-visible-specific-prerequisite-and-server-task-reload-restores-input');
 go('/ai-itrade/campaigns?enterpriseId='+enterpriseId,'nav[aria-label="活动流程步骤"]');b.wait('把营销文案变成可分享的获客页面');
 click('button',/合成模块化纺织样品/,'[aria-label="已保存营销任务"]');
 wait('[aria-label="服务器生成记录"] li button');click('button',new RegExp(copy.generationId),'[aria-label="服务器生成记录"]');
 wait('[aria-label="已保存结果版本"] select');b.select('服务器已保存结果版本','2');click('button','将此保存版本加入草稿来源');
 click('button','下一步：编辑活动');wait('[aria-label="活动草稿编辑"]');
 b.select('已保存的文案结果版本',JSON.stringify([recordId,copy.generationId,2]));b.fill('标题','B29 临时活动输入（不保存）');
 click('button',/^1\s*选择文案$/,'nav[aria-label="活动流程步骤"]');click('button',/^2\s*编辑活动$/,'nav[aria-label="活动流程步骤"]');
 assert.equal(b.evaluate('document.querySelector(\'[aria-label="活动草稿编辑"] input\').value'),'B29 临时活动输入（不保存）');
 for(const label of [/^3\s*提交与审核$/,/^4\s*发布活动$/,/^5\s*跟进线索$/])click('button',label,'nav[aria-label="活动流程步骤"]');
 b.wait('跟进访客留下的联系信息');
 assert.equal(b.evaluate('[...document.querySelectorAll(\'[aria-label="活动草稿版本管理"]\')].filter(e=>e.getClientRects().length).length'),0);
 pass('native-exact-saved-copy-selection-five-stage-flow-and-draft-preserved-across-navigation-no-implicit-write');
 go('/ai-itrade/marketing-collaboration?enterpriseId='+enterpriseId+'&recordId='+recordId,'[aria-label="营销任务协作分派"]');
 b.wait('只需自己处理时无需分派');b.wait('分派与协作成员');
 assert.match(b.evaluate('document.body.innerText'),/同事|当前企业/);pass('native-collaboration-purpose-three-step-guide-and-original-assignment-panel');
 }
 go('/admin/plugins/ai-itrade','nav[aria-label="AI-iTrade 插件栏目"],input[autocomplete=username]');
 if(b.cli(['snapshot','--page',page]).url.includes('/login')){
  const c=readSyntheticCredentials().admins[0];wait('input[autocomplete=username]');b.fill('用户名',c.username);b.fill('密码',c.password);
  const login=b.control('button',/^登\s*录$/);b.cli(['click','--page',page,'--element',login.ref,'--expect-url',login.url]);
 }
 wait('nav[aria-label="AI-iTrade 插件栏目"]');b.wait('当前有效记录总量');
 assert.equal(b.evaluate('document.querySelectorAll(\'[aria-label="管理导航"] a[href^="/admin/plugins/ai-itrade/"]\').length'),0);
 assert.equal(b.evaluate('document.querySelectorAll(\'[aria-label="管理导航"] a[href="/admin/plugins/ai-itrade"]\').length'),1);
 assert.ok(b.evaluate('document.querySelectorAll(\'nav[aria-label="AI-iTrade 插件栏目"] a\').length')>5);
 click('link','营销任务','nav[aria-label="AI-iTrade 插件栏目"]');wait('[aria-label="AI-iTrade 插件栏目"] a[aria-current=page]');
 assert.match(b.cli(['snapshot','--page',page]).url,/\/records\/marketing/);
 pass('native-one-admin-sidebar-plugin-entry-internal-authorized-tabs-and-original-business-deeplink');
 const consoleEntries=b.cli(['console','--page',page,'--limit','50']).entries??[];assert.deepEqual(consoleEntries,[]);
 result={status:'PASS',at:new Date().toISOString(),page,checks,applicationInputSha256:JSON.parse(readFileSync('.artifacts/itrade-test/B29-build.json')).inputSha256,
  runtimeCheckpoint:JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,newModelRequests:0,businessWrites:0,consoleEntries,temporaryDraftsSaved:false,priorNativePersistenceEvidence:'B28 and original owner receipts reused; UI-only navigation/retention validated here.'};
 if(resume)result.resumedFrom='B29-native-attempt5.json: four client checks passed; resumed at original Admin login after route/session settle, no prior checks or permissions changed.';
}catch(error){let detail;try{detail=JSON.parse(String(error.stdout)).error;}catch{/* preserve original failure */}result={status:'FAIL',at:new Date().toISOString(),page,checks,reason:error.message,detail,newModelRequests:0,businessWrites:0};process.exitCode=1;}
writeFileSync('.artifacts/itrade-test/B29-native.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:result.status,checks:checks.length,reason:result.reason}));
