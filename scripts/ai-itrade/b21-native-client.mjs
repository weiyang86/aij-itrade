// Original email forms, saved canonical results and chunk references only. No paid actions.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
const resume=process.argv[3]==='--resume-knowledge';
assert.deepEqual(process.argv.slice(2),resume?['--execute','--resume-knowledge']:['--execute']);
const ref=JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test/B21-reference.json'),'utf8'));
const page='a408d674-1907-46e0-aa5f-81f0b3f0878e',account=readSyntheticCredentials().clients[0];
const marketingUrl='http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId='+ref.enterpriseId+'&recordId='+ref.recordId;
const knowledgeUrl='http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId='+ref.enterpriseId+'#indexed-knowledge-questions';
const cli=(args,input)=>{const r=JSON.parse(execFileSync('orca',[...args,'--json'],{encoding:'utf8',input,timeout:45000,maxBuffer:5e6,stdio:['pipe','pipe','pipe']}));assert.equal(r.ok,true,r.error?.code);return r.result;};
const evaluate=expression=>{let r=cli(['eval','--page',page,'--expression',expression]).result;if(typeof r==='string')r=JSON.parse(r);return r;};
function control(role,name,selector){const s=cli(['snapshot','--page',page,'--interactive',...(selector?['--selector',selector]:[])]);const used=new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(m=>m[1]));const rows=Object.entries(s.refs).filter(([id,v])=>used.has(id)&&v.role===role&&(typeof name==='string'?v.name===name:name.test(v.name)));assert.equal(rows.length,1,String(name));return {url:s.url,ref:'@'+rows[0][0]};}
function activate(name,selector){const c=control('button',name,selector);cli(['focus','--page',page,'--element',c.ref,'--expect-url',c.url]);cli(['keypress','--page',page,'--key','Enter','--expect-url',c.url]);}
const wait=text=>cli(['wait','--page',page,'--text',text,'--timeout','15000']);
async function openCopy(){
  cli(['goto','--page',page,'--url',marketingUrl]);wait('进入方案文案步骤');
  activate('进入方案文案步骤');wait('当前文案的不可变来源绑定');
  const visible=evaluate('({text:document.querySelector("[aria-label=\\"查看并优化营销页面\\"]")?.innerText,value:document.querySelector("[aria-label=\\"查看并优化营销页面\\"] textarea")?.value})');
  assert.ok(visible.text.includes(ref.planId));assert.ok(visible.value.includes('B21 人工审阅'));
}
let stage='native-client-relogin';const checks=[];
try{
  if(resume){
    const previous=JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test/B21-native-client-final.log'),'utf8').trim().split('\n').at(-1));
    assert.equal(previous.stage,'original-indexed-history');assert.equal(previous.checks.length,1);assert.equal(previous.checks[0].status,'PASS');
    assert.equal(previous.checks[0].generationId,ref.linkedGeneration.id);assert.equal(previous.checks[0].revision,2);checks.push(...previous.checks);
  }else{
  cli(['reload','--page',page]);wait('当前企业');
  let c=control('button',/^账号：/);cli(['click','--page',page,'--element',c.ref,'--expect-url',c.url]);
  c=control('button','切换账号 / 退出登录');cli(['click','--page',page,'--element',c.ref,'--expect-url',c.url]);
  cli(['goto','--page',page,'--url','http://127.0.0.1:4775/ai-itrade/login']);wait('邮箱地址');
  for(const [name,value]of [['邮箱地址',account.email],['密码',account.password]]){c=control('textbox',name);cli(['fill','--page',page,'--element',c.ref,'--value-stdin','--expect-url',c.url],value);}
  activate('登录');wait('当前企业');
  stage='canonical-copy-recovery';await openCopy();
  cli(['reload','--page',page]);wait('进入方案文案步骤');await openCopy();
  checks.push({status:'PASS',name:'real-email-logout-relogin-refresh-plan-binding-original-copy-v2-recovery',generationId:ref.linkedGeneration.id,revision:2});
  }
  stage='original-indexed-history';cli(['goto','--page',page,'--url',knowledgeUrl]);wait('本人分块问答历史');
  cli(['wait','--page',page,'--selector','#indexed-knowledge-questions aside li button','--timeout','15000']);
  activate('打开问题','#indexed-knowledge-questions');wait('已重建的历史索引');
  let text=evaluate('({text:document.querySelector("#indexed-knowledge-questions")?.innerText})').text;
  assert.ok(text.includes(ref.privateQuestion.result.query));assert.ok(text.includes('已完成'));
  activate('重新核验分块 1 原文','#indexed-knowledge-questions');wait('重新核验的原文分块');wait('PDF 页码');
  text=evaluate('({text:document.querySelector("[role=dialog]")?.innerText})').text;
  assert.ok(text.includes('1（0–94）')&&text.includes('2（96–163）'));assert.ok(text.includes('Payment: USD 120 after inspection.'));
  cli(['keypress','--page',page,'--key','Escape']);
  const focused=evaluate('(async()=>{const start=performance.now();while(performance.now()-start<5000){if(!document.querySelector("[role=dialog]"))return {closed:true,text:document.activeElement?.textContent};await new Promise(r=>setTimeout(r,40));}return {closed:false};})()');
  assert.equal(focused.closed,true);assert.ok(focused.text.includes('重新核验分块'));
  cli(['reload','--page',page]);wait('本人分块问答历史');cli(['wait','--page',page,'--selector','#indexed-knowledge-questions aside li button','--timeout','15000']);activate('打开问题','#indexed-knowledge-questions');wait('已重建的历史索引');
  checks.push({status:'PASS',name:'real-relogin-refresh-original-answered-history-old-immutable-index-v4-new-active-v5-exact-PDF-pages-Escape-focus',questionId:ref.privateQuestion.id});
  const result={status:'PASS',page,marketingUrl,knowledgeUrl,checks,newModelRequests:0};writeFileSync(resolve(root,'.artifacts/itrade-test/B21-native-client.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:'PASS',checks}));
}catch(e){console.error(JSON.stringify({status:'FAIL',stage,reason:String(e.message).slice(0,350),checks,newModelRequests:0}));process.exitCode=1;}
