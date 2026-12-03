// Root-only composed build with original isolated test configuration; own host must be stopped.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {root,loadTestState} from './test-config.mjs';
import {withTestDatabase} from './test-database.mjs';
import {assertPortAvailable} from '../port-availability.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
await withTestDatabase(async()=>{});
await assertPortAvailable(4775);await assertPortAvailable(4776);
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'}),hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(git(['diff','--name-only','21b598c50b69772c53efed3b420987503d93c4b0','--','packages']),'');
const changed=[...new Set((git(['diff','--name-only','21b598c50b69772c53efed3b420987503d93c4b0'])+'\n'+git(['ls-files','--others','--exclude-standard'])).trim().split('\n'))]
 .filter(p=>p.startsWith('apps/')&&/\.(?:tsx?|mjs|css|json)$/.test(p)&&!p.split('/').some(s=>s.startsWith('._')||s.startsWith('.next')||s==='dist')).sort();
const digest=()=>hash(JSON.stringify(changed.map(p=>[p,hash(readFileSync(p))]))),inputSha256=digest();
const originals=['apps/web/tsconfig.json','apps/web/next-env.d.ts'].map(p=>[p,readFileSync(p)]);
const startedAt=new Date().toISOString();let result;
const env={...process.env,...loadTestState().values,AIJ_NEXT_DIST_DIR:'.next-b31-customer'};
const api=spawnSync(process.execPath,['scripts/run-app.mjs','api','build'],{cwd:root,env,stdio:'inherit',timeout:180000});
assert.equal(api.status,0,'Original API build');
try{result=spawnSync(process.execPath,['scripts/run-app.mjs','web','build'],{cwd:root,env,stdio:'inherit',timeout:600000});}
finally{for(const [p,b] of originals)writeFileSync(resolve(root,p),b);}
assert.equal(digest(),inputSha256);
const receipt={status:result.status===0?'PASS':'FAIL',startedAt,finishedAt:new Date().toISOString(),exitCode:result.status,inputSha256,changedApplicationInputs:changed,
 compiledOriginalApi:true,apiInputSha256:hash(JSON.stringify(changed.filter(p=>p.startsWith('apps/api/')).map(p=>[p,hash(readFileSync(p))]))),database:'127.0.0.1:55440/ai_itrade_test',webDistDir:'.next-b31-customer',newModelRequests:0,serverDeployment:'NOT_RUN'};
writeFileSync('.artifacts/itrade-test/B31-build.json',JSON.stringify(receipt,null,2),{mode:0o600});console.log(JSON.stringify(receipt));if(result.status!==0)process.exitCode=1;
