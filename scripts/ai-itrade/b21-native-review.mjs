// Root native review/version download only. Never generates or refreshes a model.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const path=resolve(root,'.artifacts/itrade-test/B21-reference.json'),ref=JSON.parse(readFileSync(path,'utf8'));
const page='a408d674-1907-46e0-aa5f-81f0b3f0878e',url='http://127.0.0.1:4775/ai-itrade/marketing?enterpriseId='+ref.enterpriseId+'&recordId='+ref.recordId;
const selector='[aria-label="查看并优化营销页面"]';
const cli=args=>{const v=JSON.parse(execFileSync('orca',[...args,'--json'],{encoding:'utf8',timeout:40000,maxBuffer:4e6}));assert.equal(v.ok,true);return v.result;};
const evaluate=expression=>{let v=cli(['eval','--page',page,'--expression',expression]).result;if(typeof v==='string')v=JSON.parse(v);return v;};
function control(role,name){const s=cli(['snapshot','--page',page,'--interactive','--selector',selector]);assert.equal(s.url,url);const used=new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(v=>v[1]));const found=Object.entries(s.refs).filter(([k,v])=>used.has(k)&&v.role===role&&v.name===name);assert.equal(found.length,1,name);return '@'+found[0][0];}
function enter(name){cli(['focus','--page',page,'--element',control('button',name),'--expect-url',url]);cli(['keypress','--page',page,'--key','Enter','--expect-url',url]);}
let stage='original-immutable-result';
try{
  const old=ref.linkedGeneration.result.versions.find(v=>v.revision===1);assert.ok(old);
  const text=old.text+'\n\nB21 人工审阅：本内容仅为合成样例，交期与市场信息须人工核实。';
  const current=evaluate('({text:document.querySelector('+JSON.stringify(selector)+')?.querySelector("textarea")?.value})');assert.equal(current.text,old.text,'Do not overwrite another edit');
  evaluate('(()=>{const f=window.fetch.bind(window);window.fetch=async(u,o)=>{const p=typeof u==="string"?u:u.url;const r=await f(u,o);if(p.includes("/plan-generations/")&&p.endsWith("/result")&&o?.method==="PATCH"){window.__b21ReviewBody=JSON.parse(o.body);window.__b21ReviewResponse=await r.clone().json();}return r;};const create=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b instanceof Blob)window.__b21Download=b.text();return create(b);};return {passiveObservation:true};})()');
  cli(['fill','--page',page,'--element',control('textbox','审阅文案'),'--value',text,'--expect-url',url]);
  stage='native-save';enter('保存审阅为新版本');let observed;
  for(let i=0;i<20;i++){observed=evaluate('({body:window.__b21ReviewBody,response:window.__b21ReviewResponse})');if(observed.response)break;await new Promise(r=>setTimeout(r,700));}
  assert.equal(observed.response?.success,true);const value=observed.response.data;
  assert.equal(value.generation.resultRevision,2);assert.equal(value.versions.find(v=>v.revision===1).text,old.text);assert.equal(value.versions.find(v=>v.revision===2).text,text);
  stage='native-download';enter('导出选定结果版本 JSON');
  let download;for(let i=0;i<15;i++){download=evaluate('(async()=>({text:window.__b21Download?await window.__b21Download:null}))()');if(download.text)break;await new Promise(r=>setTimeout(r,700));}
  const exported=JSON.parse(download.text);assert.equal(exported.version.revision,2);assert.equal(exported.version.text,text);assert.equal(exported.planBinding.planRevision,ref.planRevision);
  ref.linkedGeneration.reviewBody=observed.body;ref.linkedGeneration.result=value;ref.linkedGeneration.nativeExportVersion=2;writeFileSync(path,JSON.stringify(ref,null,2),{mode:0o600});
  const result={status:'PASS',actualNativeManualSave:true,oldRevision:1,newRevision:2,oldTextUnchanged:true,actualNativeJsonDownload:true,selectedExportRevision:2,generationId:value.generation.id,planBinding:value.planBinding,newModelRequests:0};
  writeFileSync(resolve(root,'.artifacts/itrade-test/B21-native-review.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:'PASS',generationId:value.generation.id,newRevision:2,nativeExport:true,newModelRequests:0}));
}catch(e){console.error(JSON.stringify({status:'FAIL',stage,reason:String(e.message).slice(0,350),next:'Inspect the original saved versions; never blindly repeat a write'}));process.exitCode=1;}
