// Final screenshots only: clean committed source, matching owned runtime, real loaded pages.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import { browser } from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2), ['--final']);
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json','utf8')).sourceSha,sourceSha);
const page='a97679c8-e55a-44a9-857f-f2eea0d0a284',b=browser(page),enterpriseId='25584760-4e63-5b97-ade6-0bfb654f1e75';
const output='.artifacts/itrade-test/B23-screens'; mkdirSync(output,{recursive:true}); const screenshots=[];
const selector=s=>b.cli(['wait','--page',page,'--selector',s,'--timeout','15000']);
const capture=(module,width,part='main')=>{
  b.cli(['viewport','--page',page,'--width',String(width),'--height',width===390?'844':'1040']);
  b.evaluate('document.fonts.ready.then(()=>true)');
  const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');
  assert.equal(viewport.width,width); assert.ok(viewport.scrollWidth<=width+1,'Unexpected horizontal scroll');
  const file=b.cli(['screenshot','--page',page]).path, path=output+'/'+module+'-'+width+'-'+part+'.png'; copyFileSync(file,path);
  screenshots.push({module,width,part,path,viewport,sourceSha,visualReview:'PENDING'});
};
const tab=name=>{const x=b.control('tab',name);b.cli(['focus','--page',page,'--element',x.ref,'--expect-url',x.url]);b.cli(['keypress','--page',page,'--key','Enter','--expect-url',x.url]);};
for(const module of ['dashboard','analysis','rag','lakehouse','communication']){
  const path='/ai-itrade'+(module==='dashboard'?'':'/'+module);
  b.cli(['goto','--page',page,'--url','http://127.0.0.1:4775'+path+'?enterpriseId='+enterpriseId]);
  if(module==='dashboard')b.wait('选择记录分类或任一指标');
  if(module==='analysis')b.wait('业务处理概览');
  if(module==='rag'){
    selector('[aria-label="本人分块问答历史"] li:first-child button');b.activate('打开问题','[aria-label="本人分块问答历史"] li:first-child');b.wait('合同保修期为十年');
  }
  if(module==='lakehouse')selector('[aria-label="已载入导入批次"] li:first-child button');
  if(module==='communication')b.wait('B23 纯合成跟进');
  const alerts=b.evaluate('[...document.querySelectorAll("[role=alert]")].filter(e=>e.getClientRects().length).map(e=>e.innerText).filter(Boolean)');assert.deepEqual(alerts,[]);
  capture(module,1440);capture(module,390);
  if(module==='rag'||module==='communication'){
    b.evaluate(module==='rag'?'document.querySelector("[data-knowledge-result]").scrollIntoView({block:"start"})':'document.querySelector("[aria-label=访客询盘与跟进]").scrollIntoView({block:"start"})');capture(module,390,'detail');
  }
  if(module==='analysis'){
    tab('五个预设业务问数');b.wait('本人的问数历史');capture(module,1440,'questions');
  }
  const console=b.cli(['console','--page',page,'--limit','30']);
  assert.deepEqual(console.entries??[],[],'Unexpected browser console entry on '+module);
}
writeFileSync('.artifacts/itrade-test/B23-screens.json',JSON.stringify({status:'CAPTURED_REVIEW_PENDING',sourceSha,screenshots},null,2),{mode:0o600});
console.log(JSON.stringify({status:'CAPTURED_REVIEW_PENDING',sourceSha,count:screenshots.length,paths:screenshots.map(s=>s.path)}));
