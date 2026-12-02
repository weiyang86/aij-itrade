import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2),['--final']);
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B27-build.json'));
const inputSha256=createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex');assert.equal(inputSha256,build.inputSha256);
const output='.artifacts/itrade-test/B27-screens',screenshots=[],consoleEntries={};mkdirSync(output,{recursive:true});
const capture=(b,page,width,part)=>{const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');assert.equal(viewport.width,width);assert.ok(viewport.scrollWidth<=width+1);const path=`${output}/${width}-${part}.png`;copyFileSync(b.cli(['screenshot','--page',page]).path,path);const bytes=readFileSync(path);screenshots.push({path,part,sourceSha,viewport,pngWidth:bytes.readUInt32BE(16),pngHeight:bytes.readUInt32BE(20),visualReview:'PENDING'});};
for(const [name,page,url] of [['client','8732d447-a655-4cf5-9b0f-3a6863128e73','http://127.0.0.1:4775/ai-itrade/communication?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75'],['admin','c5eb9461-de58-4433-8eef-503204da8b5a','http://127.0.0.1:4775/admin/plugins/ai-itrade/communication-settings']]){
 const b=browser(page);b.cli(['goto','--page',page,'--url',url]);b.cli(['wait','--page',page,'--selector',name==='client'?'[aria-label="原始访客询盘"]':'[aria-label="沟通配置保存状态"]','--timeout','15000']);
 for(const width of [1440,390]){
  b.cli(['viewport','--page',page,'--width',String(width),'--height',width===390?'844':'1040']);b.evaluate('document.fonts.ready.then(()=>true)');
  b.evaluate('(()=>{let e=document.querySelector("main h1");for(let n=0;e&&n<20;n++,e=e.parentElement)e.scrollTo(0,0);scrollTo(0,0);})()');capture(b,page,width,name+'-workspace');
  const visible=b.evaluate(`(()=>{const e=document.querySelector('${name==='client'?'[aria-label="回复辅助"]':'[aria-label="回复语言与模板"]'}');e.scrollIntoView({block:"center",behavior:"instant"});const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight};})()`);
  assert.ok(visible.top>=0&&visible.bottom<=visible.height+1,'Actual reply panel must be visible in its own scrolling container');capture(b,page,width,name+'-reply-settings');
 }
 b.cli(['viewport','--page',page,'--width','1440','--height','1040']);b.evaluate('(()=>{let e=document.querySelector("main h1");for(let n=0;e&&n<20;n++,e=e.parentElement)e.scrollTo(0,0);scrollTo(0,0);})()');consoleEntries[name]=b.cli(['console','--page',page,'--limit','50']).entries??[];
 assert.deepEqual(consoleEntries[name],[]);
}
const c=browser('8732d447-a655-4cf5-9b0f-3a6863128e73');
const primary=c.evaluate('(()=>{const s=getComputedStyle(document.querySelector("form button[type=submit]"));return {color:s.color,background:s.backgroundColor}})()');assert.equal(primary.color,'rgb(255, 255, 255)');
writeFileSync('.artifacts/itrade-test/B27-screens.json',JSON.stringify({status:'REVIEW_PENDING',sourceSha,inputSha256,screenshots,consoleEntries,primary},null,2),{mode:0o600});console.log(JSON.stringify({status:'REVIEW_PENDING',sourceSha,paths:screenshots.map(x=>x.path)}));
