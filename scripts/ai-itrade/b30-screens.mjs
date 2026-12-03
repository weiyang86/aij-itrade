import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
const [page]=process.argv.slice(2);assert.match(page,/^[a-f0-9-]{36}$/);
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B30-build.json'));
assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const demo=JSON.parse(readFileSync('.artifacts/itrade-test/B30-demo-flow.json')),cases=JSON.parse(readFileSync('.artifacts/itrade-test/B30-market-cases.json'));
const b=browser(page),base='http://127.0.0.1:4775',q='?enterpriseId='+demo.enterpriseId,output='.artifacts/itrade-test/B30-screens';mkdirSync(output,{recursive:true});
const screenshots=[],consoleEntries={};
const wait=s=>b.cli(['wait','--page',page,'--selector',s,'--timeout','30000']);
const go=(url,s)=>{b.cli(['goto','--page',page,'--url',base+url]);b.cli(['viewport','--page',page,'--width','1440','--height','1040']);wait(s);};
function capture(part,focus){
 for(const width of [1440,390]){
  b.cli(['viewport','--page',page,'--width',String(width),'--height','1040']);b.evaluate('document.fonts.ready.then(()=>true)');
  b.evaluate('document.querySelector('+JSON.stringify(focus)+')?.scrollIntoView({block:"center"})');
  const viewport=b.evaluate('({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})');assert.equal(viewport.width,width);assert.ok(viewport.scrollWidth<=width+1,part);
  const path=output+'/'+width+'-'+part+'.png';copyFileSync(b.cli(['screenshot','--page',page]).path,path);const png=readFileSync(path);
  screenshots.push({path,sourceSha,part,viewport,pngWidth:png.readUInt32BE(16),pngHeight:png.readUInt32BE(20),visualReview:'PENDING'});
 }
 consoleEntries[part]=b.cli(['console','--page',page,'--limit','40']).entries??[];assert.deepEqual(consoleEntries[part],[]);
}
go('/ai-itrade/marketing'+q+'&recordId='+cases.cases[1].task.id,'[aria-label="生成方案操作指引"]');wait('[aria-label="营销洞察方案工作台"][aria-busy="false"]');
capture('step2-guide','[aria-label="生成方案操作指引"]');
const choice=b.control('checkbox',/棉麻家居纺织品.*私有保存版本/);b.cli(['check','--page',page,'--element',choice.ref,'--expect-url',choice.url]);
wait('button[aria-describedby="plan-generation-reason"]:not([disabled])');capture('step2-ready','button[aria-describedby="plan-generation-reason"]');
go('/ai-itrade/marketing'+q+'&recordId='+demo.taskId,'[aria-label="方案重点"]');capture('saved-plan','[aria-label="方案重点"]');
b.activate(/^(生成内容|进入方案文案步骤)$/,'[aria-label="营销操作"]');wait('[aria-label="AI 营销文案与结果版本"] textarea');capture('saved-copy','[aria-label="AI 营销文案与结果版本"]');
go('/ai-itrade/campaigns'+q+'&campaignId='+demo.campaignId,'nav[aria-label="活动流程步骤"]');b.activate(/^3\s*提交与审核$/,'nav[aria-label="活动流程步骤"]');
wait('[aria-label="活动审批流程"]');wait('[aria-label="授权范围内的审核申请"] li button');b.activate(/餐饮外带场景.*可重复使用餐盒.*样品计划/,'[aria-label="授权范围内的审核申请"]');
b.wait('已通过 · 活动 v1');capture('approval-flow','[aria-label="活动审批流程"]');
go('/ai-itrade/campaigns'+q+'&leadId='+demo.lead.id,'[aria-label="活动线索跟进"]');b.wait('Nguyen Minh Anh');capture('lead','[aria-label="线索详情"]');
go('/ai-itrade/marketing-collaboration'+q+'&recordId='+demo.taskId,'[aria-label="营销任务协作分派"]');b.wait('当前分派（1）');capture('collaboration','[aria-label="营销任务协作分派"]');
writeFileSync('.artifacts/itrade-test/B30-screens.json',JSON.stringify({status:'REVIEW_PENDING',sourceSha,inputSha256:build.inputSha256,screenshots,consoleEntries,newModelRequests:0,
 method:'Actual native pages, unchanged original owner records, CSS viewport readback and fonts ready; no generated data or UI hidden for screenshots.'},null,2),{mode:0o600});
console.log(JSON.stringify({status:'REVIEW_PENDING',sourceSha,paths:screenshots.map(x=>x.path)}));
