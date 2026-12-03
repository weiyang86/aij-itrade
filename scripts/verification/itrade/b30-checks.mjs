import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const mode=process.argv[2];
if(mode==='lint'){
 const files=execFileSync('git',['diff','--name-only','95569bf0c11ab5f0c351b6ff2b947289938febeb'],{encoding:'utf8'}).trim().split('\n').filter(p=>p.startsWith('apps/web/')&&/\.(tsx?|mjs)$/.test(p));
 assert.ok(files.length);execFileSync('pnpm',['exec','eslint',...files,'--max-warnings=0'],{stdio:'inherit'});
}else if(mode==='cases'){
 const r=JSON.parse(readFileSync('.artifacts/itrade-test/B30-demo-flow.json'));assert.equal(r.status,'PASS');
 assert.ok(r.planId&&r.generationId&&r.campaignId&&r.assignment);assert.equal(r.fictional,true);
}else if(mode==='evidence'){
 for(const f of ['build','native'])assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B30-'+f+'.json')).status,'PASS',f);
 const b=JSON.parse(readFileSync('.artifacts/itrade-test/B30-build.json'));
 assert.equal(createHash('sha256').update(JSON.stringify(b.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),b.inputSha256);
}else throw Error('Unknown B30 check');
