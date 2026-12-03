import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
const [page,adminPage]=process.argv.slice(2);
for(const id of [page,adminPage])assert.match(id,/^[a-f0-9-]{36}$/);
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B31-build.json'));
assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const base='http://127.0.0.1:4775',q='?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75',output='.artifacts/itrade-test/B31-screens';
mkdirSync(output,{recursive:true});const screenshots=[],consoleEntries={};let b=browser(page),current=page;
const wait=selector=>b.cli(['wait','--page',current,'--selector',selector,'--timeout','30000']);
const go=(path,selector)=>{b.cli(['goto','--page',current,'--url',base+path]);b.cli(['viewport','--page',current,'--width','1440','--height','1040']);wait(selector);};
const tab=(name,selector)=>{const c=b.control('tab',name,selector);b.cli(['click','--page',current,'--element',c.ref,'--expect-url',c.url]);};
function capture(part,focus){
 for(const width of [1440,390]){
  b.cli(['viewport','--page',current,'--width',String(width),'--height','1040']);b.evaluate('document.fonts.ready.then(()=>true)');
  b.evaluate('document.querySelector('+JSON.stringify(focus)+')?.scrollIntoView({block:"start"})');
  if(focus!=='[role="dialog"]')b.evaluate('window.scrollBy(0,-96)'); // Leave the actual fixed topbar clear of the inspected heading/tabs.
  const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');assert.equal(viewport.width,width);assert.ok(viewport.scrollWidth<=width+1,part+' horizontal overflow');
  const path=output+'/'+width+'-'+part+'.png';copyFileSync(b.cli(['screenshot','--page',current]).path,path);const png=readFileSync(path);
  screenshots.push({path,sourceSha,part,viewport,pngWidth:png.readUInt32BE(16),pngHeight:png.readUInt32BE(20),visualReview:'PENDING'});
 }
 consoleEntries[part]=b.cli(['console','--page',current,'--limit','40']).entries??[];assert.deepEqual(consoleEntries[part],[]);
 b.cli(['viewport','--page',current,'--width','1440','--height','1040']);
}
go('/ai-itrade/trade-documents'+q,'[aria-label="贸易文档视图"]');capture('trade-work','[aria-label="贸易文档视图"]');
tab(/^文档库/,'[aria-label="贸易文档视图"]');wait('#trade-panel-library button:not([disabled])');capture('trade-library','#trade-panel-library');
go('/ai-itrade/trade-pdf'+q,'[aria-label="贸易PDF视图"]');capture('pdf-import','[aria-label="贸易PDF视图"]');
go('/ai-itrade/trade-collaboration'+q,'select#collaboration-record');const id=b.evaluate('Array.from(document.querySelector("select#collaboration-record").options).find(x=>x.value)?.value');assert.ok(id);
b.select('选择要协作的贸易文档',id);wait('[aria-label="贸易文档协作分派"]');capture('trade-collaboration','[aria-label="贸易文档协作分派"]');
go('/ai-itrade/trade-news'+q,'[aria-label="真实贸易资讯"] article');capture('real-news','[aria-label="真实贸易资讯"]');
go('/ai-itrade/rag'+q,'[aria-label="企业资料统一问答"] aside button');b.activate(/概括 Lao PDR LDC support/,'[aria-label="企业资料统一问答"] aside');wait('[aria-label="企业资料统一问答"] article button');
capture('unified-answer','[aria-label="企业资料统一问答"]');
b.activate('查看原文位置','[aria-label="企业资料统一问答"] article section:first-of-type');wait('[role="dialog"] pre');
// Finite modal entrance only; do not wait for unrelated/infinite progress animations.
b.evaluate('Promise.race([Promise.all(document.querySelector("[role=dialog]").getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))),new Promise(r=>setTimeout(r,800))]).then(()=>true)');
capture('source-location','[role="dialog"]');b.cli(['keypress','--page',current,'--key','Escape']);
current=adminPage;b=browser(current);go('/admin/plugins/ai-itrade/plugin-settings','[aria-label="资讯来源与定时更新设置"] input');
capture('news-settings','[aria-label="资讯来源与定时更新设置"]');
writeFileSync('.artifacts/itrade-test/B31-screens.json',JSON.stringify({status:'REVIEW_PENDING',sourceSha,inputSha256:build.inputSha256,screenshots,consoleEntries,newModelRequests:0,
 method:'Original native pages and saved data; CSS viewport readback and fonts ready; finite modal entrance wait capped at 800ms; no hidden errors or screenshot-only data.'},null,2),{mode:0o600});
console.log(JSON.stringify({status:'REVIEW_PENDING',sourceSha,paths:screenshots.map(x=>x.path)}));
