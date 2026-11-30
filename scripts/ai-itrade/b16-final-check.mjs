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
execFileSync(process.execPath,['scripts/verification/itrade/b16-module-evidence.mjs'],{stdio:'pipe'});
const runtime=read('runtime.json');assert.equal(runtime.repository,process.cwd());assert.equal(runtime.sourceSha,head);assert.equal(runtime.database,'ai_itrade_test');assert.equal(runtime.databasePort,55440);
assert.ok(execFileSync('ps',['-p',String(runtime.managerPid),'-o','args='],{encoding:'utf8'}).includes('scripts/ai-itrade/test-host.mjs serve'));
const database=await withTestDatabase(async(db,identity)=>{
  const migrations=(await db.query("SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name")).rows;
  assert.ok(migrations.some(x=>x.migration_name==='20261201001500_ai_itrade_admin_access_review'));
  const faults=(await db.query("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND (tgname LIKE 'b11v_%' OR tgname LIKE 'b16%')")).rows;
  assert.equal(faults.length,0);return{identity,originalTargetGuard:true,migrations:migrations.length,temporaryFaults:0};
});
const r=await fetch('http://127.0.0.1:4776/api/ready',{redirect:'error',signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);const readiness=(await r.json()).data;assert.equal(readiness.reason,'READY');
const paths=['/admin/plugins/ai-itrade/admin-access-review','/ai-itrade/reviews','/admin/plugins/ai-itrade','/ai-itrade'];
for(const path of paths){const res=await fetch('http://127.0.0.1:4775'+path,{redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(res.status,200);await res.body?.cancel();}
const screenshots=read('B16-screenshots-final.json').screenshots;
for(const label of ['admin-access-review','business-review-center'])for(const width of[1440,390]){
  const s=screenshots.find(x=>x.label===label&&x.width===width);assert.ok(s);assert.equal(s.sourceSha,head);assert.equal(s.visualReview,'PASS');
  assert.equal(createHash('sha256').update(readFileSync(s.path)).digest('hex'),s.sha256);
}
assert.equal(read('B16-model-accounting.json').budget.newSlots,0);
assert.equal(git(['rev-parse','HEAD']),head);assert.equal(git(['status','--porcelain']),'');
const result={status:'PASS',batch:'B16',exit:'OWNER_CHECK_PENDING',startedAt:'2026-11-30T15:31:01Z',deadline:'2026-11-30T21:31:01Z',sealedAt:new Date().toISOString(),sourceSha:head,worktree:{branch:'dev',clean:true},runtime,database,readiness,urls:paths.map(x=>'http://127.0.0.1:4775'+x),modules:['admin-enterprise-read-grant-independent-review','client-original-marketing-and-knowledge-review-center'],screenshots,model:read('B16-model-accounting.json'),workers:read('B16-workers-final.json').result.workers.filter(x=>String(x.workspace).includes('B16')),limitations:['Owner formal acceptance pending; no push/deploy/next batch','Only SysUser enterprise read grant; no general RBAC or client role review','Client center reuses ClientMember original decisions; no cross-identity Admin business approval','Synthetic independent accounts do not prove independent people or owner acceptance','Full parent cards, SMS/vector/OCR/external platform conditions unchanged','Original unknown and cost reservations preserved; supplier bill UNREPORTED']};
writeFileSync('.artifacts/itrade-test/B16-final.json',JSON.stringify(result,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({status:result.status,exit:result.exit,sourceSha:head,clean:true,modules:result.modules,screenshots:screenshots.length,newModelRequests:0}));
