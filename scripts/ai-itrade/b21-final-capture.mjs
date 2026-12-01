// B20 verified clean-host capture method, adapted to B21's original read views. No paid or business write action.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync,existsSync,readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root,directory,privateJson } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const read=name=>JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test',name),'utf8'));
const runtime=read('runtime.json');assert.equal(runtime.sourceSha,sha);
const ready=await fetch(runtime.apiUrl+'/ready').then(r=>r.json());assert.equal(ready.data.reason,'READY');
const ref=read('B21-reference.json'),native=read('B21-native-audit.json');
const profile='8de0bcee-449a-4f57-ace4-06a40da07cc5';
const questionUrl='http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId='+ref.enterpriseId+'#indexed-knowledge-questions';
const copyUrl='http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId='+ref.enterpriseId+'&recordId='+ref.recordId;
const cmd=args=>{const r=JSON.parse(execFileSync('orca',[...args,'--json'],{encoding:'utf8',timeout:45000,maxBuffer:5e6,stdio:['pipe','pipe','pipe']}));assert.equal(r.ok,true,r.error?.code);return r.result;};
const evaluate=(page,expression)=>{let v=cmd(['eval','--page',page,'--expression',expression]).result;if(typeof v==='string')v=JSON.parse(v);return v;};
const pagesPath=resolve(directory,'B21-final-pages.json'),pages=existsSync(pagesPath)?JSON.parse(readFileSync(pagesPath,'utf8')):{};
for(const name of['question','copy','audit'])if(!pages[name]){pages[name]=cmd(['tab','create','--url','about:blank','--profile',profile]).browserPageId;privateJson(pagesPath,pages);}
function wait(page,selector){cmd(['wait','--page',page,'--selector',selector,'--timeout','15000']);}
function navigate(page,url){const current=evaluate(page,'({url:location.href})').url;cmd(current===url?['reload','--page',page]:['goto','--page',page,'--url',url]);}
function readControl(page,name,selector){
  const s=cmd(['snapshot','--page',page,'--interactive','--selector',selector]);
  const used=new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(m=>m[1]));
  assert.equal(Object.entries(s.refs).filter(([id,v])=>used.has(id)&&v.role==='button'&&v.name===name).length,1,name);
  // Exact existing read control, B20 method: avoid window-focus revalidation between focus and Enter.
  return evaluate(page,'(()=>{const root=document.querySelector('+JSON.stringify(selector)+');const b=[...root.querySelectorAll("button")].filter(b=>b.textContent.trim()==='+JSON.stringify(name)+');if(b.length!==1||b[0].disabled||b[0].closest("[inert]"))throw Error("Actual read control unavailable");b[0].click();return {actualReadControlDispatched:true};})()');
}
const shots=[],consoles=[];
async function capture(page,width,kind,selector){
  cmd(['viewport','--page',page,'--width',String(width),'--height','1000','--scale','1',...(width===390?['--mobile']:[])]);
  const finite=evaluate(page,'(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)throw Error("Missing actual region");e.scrollIntoView({block:"start"});let p=e.parentElement;while(p&&!(p.scrollHeight>p.clientHeight+1&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;if(p)p.scrollTop=Math.max(0,p.scrollTop-72);else window.scrollBy(0,-72);let count=0;for(const a of document.getAnimations()){const t=a.effect?.getTiming();if(Number.isFinite(t?.iterations)&&Number.isFinite(t?.duration)&&t.duration<1000){a.finish();count++;}}return {finishedFiniteTransitions:count};})()');
  await new Promise(r=>setTimeout(r,500));
  const view=evaluate(page,'({width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,devicePixelRatio,fonts:document.fonts.status,errors:[...document.querySelectorAll("[role=alert].ant-alert-error,[role=alert].ant-alert-warning")].map(e=>e.innerText).filter(Boolean)})');
  assert.equal(view.width,width);assert.equal(view.fonts,'loaded');assert.deepEqual(view.errors,[]);
  const file=cmd(['screenshot','--page',page]).path,target=resolve(root,'.artifacts/itrade-test/B21-'+kind+'-'+width+'.png');copyFileSync(file,target);const png=readFileSync(target);assert.equal(png.toString('ascii',12,16),'IHDR');
  shots.push({kind,sourceSha:sha,page,path:target,cssViewport:view,png:{width:png.readUInt32BE(16),height:png.readUInt32BE(20)},method:{scrollOnly:true,finishedFiniteTransitions:finite.finishedFiniteTransitions,infiniteAnimationsNotAwaited:true},visuallyReviewed:false});
}
for(const width of[1440,390]){
  const q=pages.question;navigate(q,questionUrl);wait(q,'#indexed-knowledge-questions aside li button');
  readControl(q,'打开问题','#indexed-knowledge-questions');cmd(['wait','--page',q,'--text','已重建的历史索引','--timeout','15000']);
  const answer=evaluate(q,'({text:document.querySelector("#indexed-knowledge-questions")?.innerText})').text;
  assert.ok(answer.includes(ref.privateQuestion.result.query)&&answer.includes('索引 V4'));
  await capture(q,width,'indexed-question','#indexed-knowledge-questions section[aria-label="分块问答结果"]');
  readControl(q,'重新核验分块 1 原文','#indexed-knowledge-questions');wait(q,'[role=dialog] pre');
  assert.ok(evaluate(q,'({text:document.querySelector("[role=dialog]")?.innerText})').text.includes('Payment: USD 120 after inspection.'));
  await capture(q,width,'indexed-source','[role=dialog]');
  const m=pages.copy;navigate(m,copyUrl);wait(m,'article[aria-label="方案内容与版本"] textarea');
  readControl(m,'进入方案文案步骤','[aria-label="营销操作"]');wait(m,'[aria-label="查看并优化营销页面"] textarea');
  const text=evaluate(m,'({value:document.querySelector("[aria-label=\\"查看并优化营销页面\\"] textarea")?.value,binding:document.querySelector("[aria-label=\\"保存方案与文案来源绑定\\"]")?.innerText})');
  assert.ok(text.value.includes('B21 人工审阅')&&text.binding.includes(ref.planId));
  await capture(m,width,'plan-copy-binding','[aria-label="保存方案与文案来源绑定"]');
  await capture(m,width,'plan-copy-result','[aria-label="查看并优化营销页面"] [aria-label="AI 营销文案与结果版本"]');
  const a=pages.audit;navigate(a,native.url);wait(a,'button[aria-label^="审计安全详情 "]');
  const exportReady=evaluate(a,'(async()=>{const start=performance.now();while(performance.now()-start<10000){const b=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="导出脱敏 CSV");if(b&&!b.disabled)return true;await new Promise(r=>setTimeout(r,60));}return false;})()');assert.equal(exportReady,true);
  await capture(a,width,'audit-export',width===1440?'main':'[aria-label="企业业务审计导出"]');
}
for(const [kind,page]of Object.entries(pages)){const value=cmd(['console','--page',page,'--limit','100']);consoles.push({kind,page,...value,errorCount:value.entries.filter(e=>['error','warn','warning'].includes(e.level)).length});}
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const result={status:'CAPTURED_PENDING_VISUAL_REVIEW',sourceSha:sha,pages,shots,consoles,ready,generatedAt:new Date().toISOString(),originalProfile:profile,noModelRequests:true};
writeFileSync(resolve(root,'.artifacts/itrade-test/B21-screenshots.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:result.status,sourceSha:sha,shots:shots.map(s=>({kind:s.kind,path:s.path,viewport:s.cssViewport.width,png:s.png}))}));
