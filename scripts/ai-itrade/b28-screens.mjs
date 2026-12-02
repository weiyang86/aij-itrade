import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {withTestDatabase} from './test-database.mjs';
import {browser} from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2),['--final']);assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B28-build.json'));
assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const native=JSON.parse(readFileSync('.artifacts/itrade-test/B28-native.json'));assert.ok(native.originalMenuAuditId);
const page='2c49db21-3e49-4783-85cc-61a80dc61303',b=browser(page),output='.artifacts/itrade-test/B28-screens',screenshots=[],consoleEntries={};mkdirSync(output,{recursive:true});
function capture(width,part){const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');assert.equal(viewport.width,width);assert.ok(viewport.scrollWidth<=width+1,part);const path=output+'/'+width+'-'+part+'.png';copyFileSync(b.cli(['screenshot','--page',page]).path,path);const bytes=readFileSync(path);screenshots.push({path,part,sourceSha,viewport,pngWidth:bytes.readUInt32BE(16),pngHeight:bytes.readUInt32BE(20),visualReview:'PENDING'});}
for(const [part,path,selector] of [
 ['audit','/auth/audit-logs?auditId='+native.originalMenuAuditId,'[role=dialog] .ant-descriptions'],['project','/admin/plugins/ai-itrade','[aria-label="业务管理入口"]'],['authorization','/auth/overview','[aria-label="管理员授权统计"]'],['menus','/auth/menus','.ant-table-tbody tr[data-row-key]'],['plugins','/auth/plugins','.ant-table-tbody tr[data-row-key]'],['models','/auth/ai/models','.ant-table-tbody tr[data-row-key]'],['runtime','/auth/tasks','.ant-table-tbody tr[data-row-key]'],
]){
 b.cli(['goto','--page',page,'--url','http://127.0.0.1:4775'+path]);b.cli(['wait','--page',page,'--selector',selector,'--timeout','15000']);
 for(const width of [1440,390]){
  b.cli(['viewport','--page',page,'--width',String(width),'--height',width===390?'844':'1040']);b.evaluate('document.fonts.ready.then(()=>true)');
  b.evaluate('(()=>{let e=document.querySelector("main h1");for(let n=0;e&&n<20;n++,e=e.parentElement)e.scrollTo(0,0);scrollTo(0,0);})()');capture(width,part);
 }
 consoleEntries[part]=b.cli(['console','--page',page,'--limit','40']).entries??[];assert.deepEqual(consoleEntries[part],[]);
}
await withTestDatabase(async()=>{});const logout=b.control('button','退出登录');b.cli(['click','--page',page,'--element',logout.ref,'--expect-url',logout.url]);b.cli(['wait','--page',page,'--selector','input[autocomplete=username]','--timeout','15000']);
for(const width of [1440,390]){b.cli(['viewport','--page',page,'--width',String(width),'--height',width===390?'844':'1040']);b.evaluate('document.fonts.ready.then(()=>true)');capture(width,'login');}
assert.doesNotMatch(b.evaluate('document.body.textContent'),/AIJ Foundation|开发底座|AIJ\s*底座/);
consoleEntries.login=b.cli(['console','--page',page,'--limit','40']).entries??[];assert.deepEqual(consoleEntries.login.filter(row=>!JSON.stringify(row).includes('401')),[]);
writeFileSync('.artifacts/itrade-test/B28-screens.json',JSON.stringify({status:'REVIEW_PENDING',sourceSha,inputSha256:build.inputSha256,screenshots,consoleEntries,method:'Actual viewport; original inner scrolling container reset; fonts ready. No business errors hidden.'},null,2),{mode:0o600});console.log(JSON.stringify({status:'REVIEW_PENDING',sourceSha,paths:screenshots.map(row=>row.path)}));
