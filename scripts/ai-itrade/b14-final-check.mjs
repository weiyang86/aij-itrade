// Final read-only seal. Requires real native/HTTP proofs and visually reviewed same-HEAD PNGs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {withTestDatabase} from './test-database.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const root=process.cwd(),dir=resolve(root,'.artifacts/itrade-test');
const read=name=>JSON.parse(readFileSync(resolve(dir,name),'utf8'));
const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const head=git(['rev-parse','HEAD']);assert.equal(git(['branch','--show-current']),'dev');assert.equal(git(['status','--porcelain']),'');
const runtime=read('runtime.json');assert.equal(runtime.repository,root);assert.equal(runtime.sourceSha,head);
assert.equal(runtime.database,'ai_itrade_test');assert.equal(runtime.databasePort,55440);
const manager=execFileSync('ps',['-p',String(runtime.managerPid),'-o','args='],{encoding:'utf8'});
assert.ok(manager.includes('scripts/ai-itrade/test-host.mjs serve'));
const database=await withTestDatabase(async(db,identity)=>{
 const {rows:[migration]}=await db.query("SELECT migration_name FROM _prisma_migrations WHERE migration_name='20261130164000_ai_itrade_pdf_knowledge_import' AND finished_at IS NOT NULL AND rolled_back_at IS NULL");assert.ok(migration);
 assert.equal((await db.query("SELECT tgname FROM pg_trigger WHERE tgname='ai_itrade_pdf_import_immutable' AND NOT tgisinternal")).rowCount,1);
 return {identity,migration:migration.migration_name,originalGuard:true};
});
const ready=await fetch('http://127.0.0.1:4776/api/ready',{redirect:'error',signal:AbortSignal.timeout(5000)});assert.equal(ready.status,200);
const readiness=await ready.json();assert.equal(readiness.success,true);assert.equal(readiness.data.reason,'READY');
const urls=['/ai-itrade','/admin/plugins/ai-itrade','/ai-itrade/shared-knowledge-questions','/ai-itrade/pdf-knowledge','/ai-itrade/trade-collaboration','/ai-itrade/trade-documents'];
for(const path of urls){const response=await fetch('http://127.0.0.1:4775'+path,{redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(response.status,200,path);await response.body?.cancel();}
const proofs=['B14-shared-http.json','B14-trade-collaboration-http.json','B14-security-http.json','B14-pdf-http.json','B14-pdf-security-http.json',
 'B14-pdf-pagination-http.json','B14-pdf-question-http.json','B14-trade-versions-http.json','B14-trade-versions-readback.json','B14-regression-http.json',
 'B14-shared-native-observed.json','B14-trade-native.json','B14-pdf-native.json','B14-pdf-negative-native.json','B14-trade-versions-native.json'];
for(const name of proofs){const value=read(name);assert.equal(value.status,'PASS',name);if(value.requests)assert.ok(value.requests.every(x=>x.pass),name);}
const required=['shared','pdf','trade-collaboration','trade-versions','admin'].flatMap(name=>['desktop','narrow'].map(size=>name+'-final-'+size));
const screenshots=read('B14-screenshots.json').screenshots.filter(s=>required.includes(s.name));assert.equal(screenshots.length,required.length);
for(const name of required){const shot=screenshots.find(s=>s.name===name);assert.ok(shot,name);assert.equal(shot.sourceSha,head);assert.equal(shot.runtimeDeclaredSha,head);
 assert.equal(shot.uncommitted,false);assert.equal(shot.visualReview,'PASS',name);assert.ok(shot.metrics.scrollWidth<=shot.metrics.bodyWidth,name);
 assert.equal(createHash('sha256').update(readFileSync(shot.path)).digest('hex'),shot.sha256);}
const workers=read('B14-workers-final.json').result.workers.filter(w=>String(w.workspace).includes('B14'));
assert.ok(workers.length>=5);assert.ok(workers.every(w=>['succeeded','stopped'].includes(w.state)&&w.liveness==='exited'));
const model=read('B14-model-accounting.json');assert.equal(model.status,'PASS');assert.equal(model.budget.newSlots,3);assert.equal(model.budget.cumulativeSlots,39);
assert.ok(model.requestHardLimit<=44);assert.ok(BigInt(model.budget.usedAndReservedNanos)<=1000000000n);
assert.ok(BigInt(model.budget.newChargedAndReservedNanos)<=150000000n);assert.equal(model.budget.allUnsettledReservationNanos,'28384000');
assert.equal(git(['rev-parse','HEAD']),head);assert.equal(git(['status','--porcelain']),'');
const value={status:'PASS',batch:'B14',exit:'OWNER_CHECK_PENDING',startedAt:'2026-11-30T07:13:16Z',sealedAt:new Date().toISOString(),
 sourceSha:head,worktree:{branch:'dev',clean:true},runtime,database,readiness:readiness.data,urls:urls.map(p=>'http://127.0.0.1:4775'+p),
 demoUrls:Object.fromEntries(screenshots.filter(s=>s.name.endsWith('-desktop')).map(s=>[s.name,s.metrics.url])),
 modules:['shared-knowledge-questions','pdf-knowledge','trade-collaboration','trade-versions'],proofs,screenshots,workers,model,
 limitations:['No owner formal acceptance, push, deployment or new batch','Text PDF only; no scan OCR or vector retrieval',
  'D standalone 63-case HTTP plan not run as one executor; separate actual focused matrices retained','Supplier bill unreported; original unknown reservation retained']};
writeFileSync(resolve(dir,'B14-final.json'),JSON.stringify(value,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({status:value.status,exit:value.exit,sourceSha:head,clean:true,modules:value.modules,screenshots:screenshots.length,newModelRequests:model.budget.newSlots}));
