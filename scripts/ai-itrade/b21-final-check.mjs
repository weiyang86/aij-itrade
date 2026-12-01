// Final receipt from original persisted evidence, clean HEAD and actual owned ready host. No business writes/inference.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2),['--read-only']);
const read=name=>JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test',name),'utf8'));
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'');
const runtime=read('runtime.json');assert.equal(runtime.sourceSha,sha);
const ready=await fetch(runtime.apiUrl+'/ready').then(r=>r.json());assert.equal(ready.data.reason,'READY');
const screenshots=read('B21-screenshots.json');assert.equal(screenshots.status,'PASS');assert.equal(screenshots.sourceSha,sha);
assert.equal(screenshots.shots.length,10);assert.ok(screenshots.shots.every(s=>s.sourceSha===sha&&s.visuallyReviewed));
assert.ok(screenshots.consoles.every(c=>c.errorCount===0&&!c.truncated));
for(const file of['B21-http.json','B21-safety-http.json','B21-native.json'])assert.equal(read(file).status,'PASS');
const model=read('B21-model-accounting.json');assert.equal(model.status,'PASS');assert.equal(model.newModelRequests,4);assert.equal(model.cumulativeSlots,48);
assert.ok(BigInt(model.newFeesNanos)<=50000000n);assert.equal(model.originalHistoryUnknownAndReservationsPreserved,true);
const mText=readFileSync(resolve(root,'.artifacts/itrade-test/B21-formal-M-final.log'),'utf8');
const formalM=mText.trim().split('\n').map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(x=>x?.taskId==='IT-004-Z').at(-1);assert.equal(formalM.status,'PASS');
const linear=read('B21-linear-final.json');assert.equal(linear.status,'PASS');assert.equal(linear.hasNextPage,false);assert.ok(linear.cards.length===2&&linear.cards.every(c=>c.statusType==='completed'));
const wanted=new Set(['ctx_3d5fad53234d','ctx_c17195127c5c','ctx_911ea1016118','ctx_b9910eae1603']);
const workers=read('B21-workers-final.json').result.workers.filter(w=>wanted.has(w.dispatchId));assert.equal(workers.length,4);assert.ok(workers.every(w=>w.state==='succeeded'&&w.liveness==='exited'&&w.terminalState==='released'));
const database=await withTestDatabase(async(_db,identity)=>identity);
const smtp=JSON.parse(execFileSync(process.execPath,['scripts/ai-itrade/test-smtp.mjs','status'],{encoding:'utf8'}));assert.equal(smtp.status,'RUNNING');assert.equal(smtp.port,4777);
const commits=execFileSync('git',['log','--format=%H%x09%s','e459d468457a0556fc4336b1405230d57bf96b1b..HEAD'],{encoding:'utf8'}).trim().split('\n').map(line=>{const[sha,title]=line.split('\t');return {sha,title};});
assert.equal(commits.length,6);assert.equal(commits[0].title,'IT-B21-E 知识工作区按入口装配与冷启动修复');
assert.ok(commits.some(c=>c.title==='IT-B21-M 分块问答与方案文案共享装配及真实验收'));
const eText=readFileSync(resolve(root,'.artifacts/itrade-test/B21-formal-E.log'),'utf8');
const formalE=eText.trim().split('\n').map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(x=>x?.taskId==='IT-014-D').at(-1);assert.equal(formalE.status,'PASS');
const startedAt='2026-12-01T19:53:32Z',deadline='2026-12-01T23:30:00Z',hours=(Date.now()-Date.parse(startedAt))/3600000;
assert.ok(Date.now()<=Date.parse(deadline));assert.ok(hours+5<=10);
const result={status:'PASS',batch:'B21',exitState:'OWNER_CHECK_PENDING',startedAt,deadline,closedAt:new Date().toISOString(),sourceSha:sha,clean:true,branch:'dev',runtime,ready,database,smtp,writerStops:workers,commits,
  integrationTask:'task_c489d2da80ec',repairTask:'task_794e3890eeac',verification:{M:formalM.evidenceDirectory,E:formalE.evidenceDirectory},
  modules:[{name:'持久分块词项检索驱动原知识问答',url:read('B21-native-client.json').knowledgeUrl},
    {name:'保存方案驱动原文案生成与人工版本',url:read('B21-native-client.json').marketingUrl},
    {name:'Admin企业业务审计脱敏CSV导出',url:read('B21-native-audit.json').url}],
  model,screenshots:screenshots.shots,console:screenshots.consoles,linear,
  budget:{fragments:7,maximumFragments:7,rootWallClockHours:hours,engineeringHoursConservativeUpperBound:hours+5,maximumEngineeringHours:10,rootBudgetReservedHours:3,
    basis:'Root elapsed plus four Worker 75-minute upper bounds; overestimates actual work and does not claim waiting as output.'},
  progress:{productEngineeringEstimate:0.74,range:[0.72,0.76],basis:'Frozen-scope engineering judgment after three integration slices; not owner acceptance, full-scope re-audit or statistical confidence.',
    deduplicatedLeafDoneRate:linear.doneLeaves/linear.leaves,leafDone:linear.doneLeaves,leaves:linear.leaves,actualParentIdDedup:true},
  limitations:['Original knowledge model input remains bounded verified quote excerpts, not full chunk text or vector RAG. Private PDF sample partially refuses unsupported payment/delivery facts.',
    'Fourth real request was an acceptance-account permission assumption error; ledger retained, total48/48, no further model requests.',
    'New shared synthetic publication was withdrawn by original owner; its prior answers/citations are deliberately inaccessible.',
    'Admin bound-plan copy exposes metadata only, until a trustworthy Admin private-source text contract exists.',
    'Linear free issue quota prevented C/D/M child creation; no fake IDs or parent closure.',
    'Vector/embedding, images, SMS, external channels and full parent-card acceptance remain outside this batch.'],
  noPush:true,noDeployment:true,noNextBatch:true,ownerAcceptanceNotBackfilled:true,finalDocument:'docs/ai-itrade/execution/BATCH-20261202-B21.md'};
writeFileSync(resolve(root,'.artifacts/itrade-test/B21-final.json'),JSON.stringify(result,null,2),{mode:0o600});
console.log(JSON.stringify({status:'PASS',sourceSha:sha,clean:true,exitState:result.exitState,modules:result.modules,modelRequests:model.newModelRequests,newCostNanos:model.newFeesNanos,leafDone:linear.doneLeaves,leaves:linear.leaves,wallClockHours:hours}));
