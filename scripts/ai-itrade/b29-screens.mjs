import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2),['--final']);
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B29-build.json'));
assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const b=browser('45ad3d2b-67fa-4c86-9d22-0949b7bc2efb'),page='45ad3d2b-67fa-4c86-9d22-0949b7bc2efb';
const base='http://127.0.0.1:4775',scope='25584760-4e63-5b97-ade6-0bfb654f1e75',task='53c88b10-1c8c-4098-a25b-eb85a567e11c';
const copy=JSON.parse(readFileSync('.artifacts/itrade-test/B22-native-copy.json')),output='.artifacts/itrade-test/B29-screens';mkdirSync(output,{recursive:true});
const screenshots=[],consoleEntries={};
const wait=s=>b.cli(['wait','--page',page,'--selector',s,'--timeout','15000']);
const click=(role,name,selector)=>{const e=b.control(role,name,selector);b.cli(['focus','--page',page,'--element',e.ref,'--expect-url',e.url]);b.cli(['keypress','--page',page,'--key','Enter','--expect-url',e.url]);};
const settle=()=>b.evaluate('Promise.race([Promise.allSettled(document.getAnimations().filter(a=>a.effect?.target?.closest?.(".ant-drawer-open")).map(a=>a.finished)),new Promise(r=>setTimeout(r,450))]).then(()=>true)');
function go(path,selector){b.cli(['goto','--page',page,'--url',base+path]);b.cli(['viewport','--page',page,'--width','1440','--height','1040']);wait(selector);}
function capture(part,focus){for(const width of [1440,390]){
 b.cli(['viewport','--page',page,'--width',String(width),'--height',width===390?'844':'1040']);b.evaluate('document.fonts.ready.then(()=>true)');settle();
 b.evaluate('(()=>{for(const e of document.querySelectorAll("main,.ant-drawer-body"))e.scrollTo(0,0);scrollTo(0,0);})()');
 if(focus)b.evaluate('document.querySelector('+JSON.stringify(focus)+')?.scrollIntoView({block:"center"})');
 if(part==='admin'&&width===1440)b.evaluate('document.querySelector(\'[aria-label="管理导航"] a[href="/admin/plugins/ai-itrade"]\')?.scrollIntoView({block:"end"})');
 const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');assert.equal(viewport.width,width);assert.ok(viewport.scrollWidth<=width+1,part);
 const path=output+'/'+width+'-'+part+'.png';copyFileSync(b.cli(['screenshot','--page',page]).path,path);const bytes=readFileSync(path);
 screenshots.push({path,part,sourceSha,viewport,pngWidth:bytes.readUInt32BE(16),pngHeight:bytes.readUInt32BE(20),visualReview:'PENDING'});
 }consoleEntries[part]=b.cli(['console','--page',page,'--limit','40']).entries??[];assert.deepEqual(consoleEntries[part],[]);}
go('/admin/plugins/ai-itrade','nav[aria-label="AI-iTrade 插件栏目"]');b.wait('当前有效记录总量');capture('admin');
go('/ai-itrade/marketing?enterpriseId='+scope+'&recordId='+task,'[aria-label="方案重点"]');capture('marketing');capture('marketing-summary','[aria-label="方案重点"]');
click('button','任务历史与导出');wait('.ant-drawer-open [role=dialog]');capture('history');click('button',/^(Close|关闭|关\s*闭)$/,'.ant-drawer-open');settle();
const old=b.evaluate('[...document.querySelector(\'[aria-label="已保存营销任务"] select\').options].find(o=>o.textContent.startsWith("B18_")&&o.textContent.includes("版本 2"))?.value');assert.ok(old);
go('/ai-itrade/marketing?enterpriseId='+scope+'&recordId='+encodeURIComponent(old),'#marketing-generation-reason');capture('blocked');capture('blocked-reason','#marketing-generation-reason');
go('/ai-itrade/campaigns?enterpriseId='+scope,'nav[aria-label="活动流程步骤"]');wait('[aria-label="已保存营销任务"] li button');
click('button',/合成模块化纺织样品/,'[aria-label="已保存营销任务"]');wait('[aria-label="服务器生成记录"] li button');
click('button',new RegExp(copy.generationId),'[aria-label="服务器生成记录"]');wait('[aria-label="已保存结果版本"] select');b.select('服务器已保存结果版本','2');click('button','将此保存版本加入草稿来源');capture('campaign-source');
click('button','下一步：编辑活动');wait('[aria-label="活动草稿编辑"]');b.select('已保存的文案结果版本',JSON.stringify([task,copy.generationId,2]));capture('campaign-draft');
go('/ai-itrade/marketing-collaboration?enterpriseId='+scope+'&recordId='+task,'[aria-label="营销任务协作分派"]');b.wait('分派与协作成员');capture('collaboration');
writeFileSync('.artifacts/itrade-test/B29-screens.json',JSON.stringify({status:'REVIEW_PENDING',sourceSha,inputSha256:build.inputSha256,screenshots,consoleEntries,
 method:'Real authorized pages; exact CSS viewport read back; fonts and bounded drawer transitions; original source selectors, no saved changes or injected actions.'},null,2),{mode:0o600});
console.log(JSON.stringify({status:'REVIEW_PENDING',sourceSha,paths:screenshots.map(s=>s.path)}));
