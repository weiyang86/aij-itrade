// Presentation-only build. Reuse the unchanged, already compiled original API.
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
assert.equal(git(['diff','--name-only','8c4fb88445b898c1cde9191e77a11a7eeda87d70','--','apps/api','packages']),'');
const previous=JSON.parse(readFileSync('.artifacts/itrade-test/B28-build.json','utf8'));
assert.equal(previous.status,'PASS');
assert.equal(hash(JSON.stringify(previous.changedApplicationInputs.filter(p=>p.startsWith('apps/api/')).map(p=>[p,hash(readFileSync(p))]))),previous.apiInputSha256);
const changed=[...new Set((git(['diff','--name-only','8c4fb88445b898c1cde9191e77a11a7eeda87d70'])+'\n'+git(['ls-files','--others','--exclude-standard'])).trim().split('\n'))]
 .filter(p=>p.startsWith('apps/')&&/\.(?:tsx?|mjs|css|json)$/.test(p)&&!p.split('/').some(s=>s.startsWith('._'))).sort();
const digest=()=>hash(JSON.stringify(changed.map(p=>[p,hash(readFileSync(p))]))),inputSha256=digest();
const originals=['apps/web/tsconfig.json','apps/web/next-env.d.ts'].map(p=>[p,readFileSync(p)]);
const startedAt=new Date().toISOString();let result;
try{result=spawnSync(process.execPath,['scripts/run-app.mjs','web','build'],{cwd:root,env:{...process.env,...loadTestState().values,AIJ_NEXT_DIST_DIR:'.next-b29-customer'},stdio:'inherit',timeout:600000});}
finally{for(const [p,b] of originals)writeFileSync(resolve(root,p),b);}
assert.equal(digest(),inputSha256);
const receipt={status:result.status===0?'PASS':'FAIL',startedAt,finishedAt:new Date().toISOString(),exitCode:result.status,inputSha256,changedApplicationInputs:changed,
 reusedUnchangedApi:{receipt:'.artifacts/itrade-test/B28-build.json',apiInputSha256:previous.apiInputSha256},database:'127.0.0.1:55440/ai_itrade_test',webDistDir:'.next-b29-customer',newModelRequests:0,serverDeployment:'NOT_RUN'};
writeFileSync('.artifacts/itrade-test/B29-build.json',JSON.stringify(receipt,null,2),{mode:0o600});console.log(JSON.stringify(receipt));if(result.status!==0)process.exitCode=1;
