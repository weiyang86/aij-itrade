import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

assert.deepEqual(process.argv.slice(2),['--root-af235']);
assert.equal(process.cwd(),'/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const root='.artifacts/auto-ai-program-20261105/W26';mkdirSync(root,{recursive:true});
const own=mkdtempSync(join(root,'AF235-acceptance-'));
const source=JSON.parse(readFileSync('docs/planning/auto-ai-program-20261105/W26/AF-235-ROOT_SOURCES.json','utf8'));
const inputs=source.files.map(f=>({path:f.path,sha256:hash(readFileSync(f.path))}));
writeFileSync(join(own,'inputs.json'),JSON.stringify(inputs,null,2)+'\n');
const before=new Set(readdirSync(root).filter(n=>n.startsWith('AF235-live-')));
const result=spawnSync(process.execPath,['--test','--test-reporter=tap','scripts/verification/client-document-generation-application-live.test.mjs'],{
 cwd:process.cwd(),env:{...process.env,AIJ_AF235_ROOT_ACCEPTANCE:'true'},encoding:'utf8',timeout:600000,maxBuffer:6*1024*1024});
writeFileSync(join(own,'actual.log'),(result.stdout??'')+'\n'+(result.stderr??''));
assert.equal(result.status,0,'AF235_REAL_ACCEPTANCE_FAILED: '+own);
for(const pattern of [/# tests 1\b/,/# pass 1\b/,/# fail 0\b/,/# skipped 0\b/])assert.match(result.stdout,pattern);
const created=readdirSync(root).filter(n=>n.startsWith('AF235-live-')&&!before.has(n));assert.equal(created.length,1);
const artifact=join(root,created[0]);
const proof=JSON.parse(readFileSync(join(artifact,'proof.json'),'utf8')),closed=JSON.parse(readFileSync(join(artifact,'closed.json'),'utf8'));
assert.equal(proof.status,'PASS');assert.equal(proof.task,'AF-235');assert.equal(proof.cases.length,3);assert.equal(proof.ownerAcceptance,'PENDING');
assert.deepEqual(closed,{status:'CLOSED',applicationPools:0,ownedSockets:0,providerClosed:true,environmentRestored:true});
for(const f of inputs)assert.equal(hash(readFileSync(f.path)),f.sha256,f.path);
writeFileSync(join(own,'receipt.json'),JSON.stringify({task:'AF-235',status:'PASS',exitCode:0,artifact,
 actualBusinessTests:1,actualGroups:3,finalInputFiles:inputs.length,allOwnedResourcesClosed:true,browserNative:'NOT_RUN_AF236_AF237',ownerAcceptance:'PENDING'},null,2)+'\n');
console.log(JSON.stringify({task:'AF-235',status:'PASS',actualOriginalApiAuthPgAndSdk:true,realCompareApplyOriginalSave:true,
 sameStableComposition:true,onePatchOneVersionOneAudit:true,defaultOffAndNoExecuteGrantSupported:true,currentGrantDenial:true,artifact,receipt:own,ownerAcceptance:'PENDING'}));
