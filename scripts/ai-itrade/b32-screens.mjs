import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
const [page]=process.argv.slice(2);assert.match(page,/^[a-f0-9-]{36}$/);
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B32-build.json'));
assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const b=browser(page),q='?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75',out='.artifacts/itrade-test/B32-screens';
const record=JSON.parse(readFileSync('.artifacts/itrade-test/B32-native.json')).imported;
mkdirSync(out,{recursive:true});const screenshots=[],consoleEntries={};
const wait=selector=>b.cli(['wait','--page',page,'--selector',selector,'--timeout','20000']);
const go=(path,selector)=>{b.cli(['goto','--page',page,'--url','http://127.0.0.1:4775'+path]);b.cli(['viewport','--page',page,'--width','1440','--height','1040']);wait(selector);};
function capture(part,focus){
 for(const width of [1440,390]){
  b.cli(['viewport','--page',page,'--width',String(width),'--height','1040']);b.evaluate('document.fonts.ready.then(()=>true)');
  b.evaluate('document.querySelector('+JSON.stringify(focus)+')?.scrollIntoView({block:"start"})');if(focus!=='[role="dialog"]')b.evaluate('window.scrollBy(0,-96)');
  const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');assert.equal(viewport.width,width);assert.ok(viewport.scrollWidth<=width+1,part+' horizontal overflow');
  const path=out+'/'+width+'-'+part+'.png';copyFileSync(b.cli(['screenshot','--page',page]).path,path);const png=readFileSync(path);
  screenshots.push({path,sourceSha,part,viewport,pngWidth:png.readUInt32BE(16),pngHeight:png.readUInt32BE(20),visualReview:'PENDING'});
 }
 consoleEntries[part]=b.cli(['console','--page',page,'--limit','40']).entries??[];assert.deepEqual(consoleEntries[part],[]);
 b.cli(['viewport','--page',page,'--width','1440','--height','1040']);
}
go('/ai-itrade/trade-documents'+q+'&recordId='+record.recordId,'[aria-label="贸易文档处理步骤"] li:nth-child(2) button:not([disabled])');
capture('trade-saved-source','main h1');
b.activate('2 AI 识别 摘要与字段复核','[aria-label="贸易文档处理步骤"]');wait('[aria-label="AI贸易文本识别与人工更正"] button:not([disabled])');
capture('trade-recognition','main h1');
go('/ai-itrade/trade-pdf'+q,'[aria-label="贸易PDF视图"]');
const history=b.control('tab',/^导入记录/,'[aria-label="贸易PDF视图"]');b.cli(['click','--page',page,'--element',history.ref,'--expect-url',history.url]);
wait('[aria-label="贸易PDF导入与原记录流程"] ul button:not([disabled])');b.activate(/^越南采购合同（演示）\.pdf/,'[aria-label="贸易PDF导入与原记录流程"]');
b.wait('原贸易不可变源版本 1');capture('pdf-chinese-source','[aria-label="已重新核验的贸易源版本"]');
go('/ai-itrade/marketing'+q+'&recordId=516db87f-ea7f-489a-9073-0ef86cb49e92','[aria-label="方案重点"]');
capture('marketing-plan','[aria-label="营销洞察方案工作台"]');
b.activate('进入方案文案步骤','[aria-label="营销操作"]');wait('[aria-label="AI 营销文案与结果版本"]');
capture('marketing-preview','[aria-label="查看并优化营销页面"]');
go('/ai-itrade/trade-news'+q,'[aria-label="真实贸易资讯"] article button');capture('news-list','[aria-label="真实贸易资讯"]');
const industry=b.control('tab',/^行业与供应链/);b.cli(['click','--page',page,'--element',industry.ref,'--expect-url',industry.url]);wait('[role="tab"][aria-selected="true"]:not([disabled])');
capture('news-industry','[aria-label="真实贸易资讯"]');
b.activate(/^查看资讯：Germany contributes/,'[aria-label="真实贸易资讯"]');wait('[role="dialog"]');
b.evaluate('Promise.race([Promise.all(document.querySelector("[role=dialog]").getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))),new Promise(r=>setTimeout(r,800))]).then(()=>true)');
capture('news-detail','[role="dialog"]');
writeFileSync('.artifacts/itrade-test/B32-screens.json',JSON.stringify({status:'REVIEW_PENDING',sourceSha,inputSha256:build.inputSha256,screenshots,consoleEntries,newModelRequests:0,
 method:'Original persisted data after genuine re-login; actual CSS viewport readback/fonts ready; finite modal transition capped800ms; no hidden errors or screenshot-only data.'},null,2),{mode:0o600});
console.log({status:'REVIEW_PENDING',sourceSha,paths:screenshots.map(x=>x.path)});
