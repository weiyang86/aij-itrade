// Read-only seal; never invokes paid inference, changes authority, or repairs evidence.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {withTestDatabase} from './test-database.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const read=name=>JSON.parse(readFileSync('.artifacts/itrade-test/'+name,'utf8'));
const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const head=git(['rev-parse','HEAD']);assert.equal(git(['branch','--show-current']),'dev');assert.equal(git(['status','--porcelain']),'');
execFileSync(process.execPath,['scripts/verification/itrade/b17-module-evidence.mjs'],{stdio:'pipe'});
const runtime=read('runtime.json');assert.equal(runtime.repository,process.cwd());assert.equal(runtime.sourceSha,head);assert.equal(runtime.database,'ai_itrade_test');assert.equal(runtime.databasePort,55440);
assert.ok(execFileSync('ps',['-p',String(runtime.managerPid),'-o','args='],{encoding:'utf8'}).includes('scripts/ai-itrade/test-host.mjs serve'));
const database=await withTestDatabase(async(db,identity)=>{
  const migrations=(await db.query("SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name")).rows;
  assert.ok(migrations.some(x=>x.migration_name==='20261201072500_ai_itrade_trade_pdf_project_scope'));
  const faults=(await db.query("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND (tgname LIKE 'b11v_%' OR tgname LIKE 'b17%')")).rows;
  assert.equal(faults.length,0);return{identity,originalTargetGuard:true,migrations:migrations.length,temporaryFaults:0};
});
const r=await fetch('http://127.0.0.1:4776/api/ready',{redirect:'error',signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);const readiness=(await r.json()).data;assert.equal(readiness.reason,'READY');
const paths=["/ai-itrade/trade-pdf","/admin/plugins/ai-itrade/records/campaigns","/admin/plugins/ai-itrade/records/leads","/ai-itrade/trade-documents"];
for(const path of paths){const res=await fetch('http://127.0.0.1:4775'+path,{redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(res.status,200);await res.body?.cancel();}
const screenshots=read('B17-screenshots-final.json').screenshots;
for(const label of ['trade-pdf','admin-campaign-leads'])for(const width of[1440,390]){
  const s=screenshots.find(x=>x.label===label&&x.width===width);assert.ok(s);assert.equal(s.sourceSha,head);assert.equal(s.visualReview,'PASS');
  assert.equal(createHash('sha256').update(readFileSync(s.path)).digest('hex'),s.sha256);
}
assert.equal(read('B17-model-accounting.json').budget.newSlots,3);
const workers=read('B17-workers-final.json').result.workers.filter(x=>String(x.workspace).includes('B17'));assert.ok(workers.length>=6);assert.ok(workers.every(x=>x.terminalState==="released"&&x.liveness==="exited"));
assert.equal(git(['rev-parse','HEAD']),head);assert.equal(git(['status','--porcelain']),'');
const result={status:'PASS',batch:'B17',exit:'OWNER_CHECK_PENDING',startedAt:'2026-11-30T22:28:15Z',deadline:'2026-12-01T04:28:15Z',sealedAt:new Date().toISOString(),sourceSha:head,worktree:{branch:'dev',clean:true},runtime,database,readiness,urls:paths.map(x=>'http://127.0.0.1:4775'+x),modules:['trade-text-pdf-to-recognition-review-report','admin-explicit-enterprise-campaign-masked-lead-ledger'],screenshots,model:read('B17-model-accounting.json'),workers:read('B17-workers-final.json').result.workers.filter(x=>String(x.workspace).includes('B17')),limitations:["Owner formal acceptance pending; no push/deploy/next batch","Text PDFs only, no scan OCR; original lower limit 6000 UTF-16 characters AND 6000 UTF-8 bytes, at most 5MiB/20 pages","Admin query only: contacts masked, no write/export authority added; source links require independent functional permissions","Existing recognition read is first 20 matching-source candidates; original history remains available","Full parent cards and SMS/vector/external-platform conditions remain; synthetic documents and accounts only","Original unknown and reservation history preserved; supplier bill UNREPORTED"]};
writeFileSync('.artifacts/itrade-test/B17-final.json',JSON.stringify(result,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({status:result.status,exit:result.exit,sourceSha:head,clean:true,modules:result.modules,screenshots:screenshots.length,newModelRequests:3}));
