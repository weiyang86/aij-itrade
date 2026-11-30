// Readback only: no authentication, DB mutations or repeated supplier execution.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync('.artifacts/itrade-test/B14-'+name+'.json','utf8'));
const http=['shared-http','trade-collaboration-http','security-http','pdf-http','pdf-security-http','pdf-pagination-http','pdf-question-http',
  'trade-versions-http','trade-versions-readback','regression-http'];
for(const name of http){const e=read(name);assert.equal(e.status,'PASS',name);assert.ok(e.requests.length>0);assert.ok(e.requests.every(r=>r.pass),name);}
for(const name of ['shared-native-observed','trade-native','pdf-native','pdf-negative-native','trade-versions-native'])assert.equal(read(name).status,'PASS',name);
const account=read('model-accounting');assert.equal(account.status,'PASS');assert.ok(account.budget.newSlots<=8);assert.ok(account.requestHardLimit<=44);
assert.ok(BigInt(account.budget.usedAndReservedNanos)<=1000000000n);assert.ok(BigInt(account.budget.newChargedAndReservedNanos)<=150000000n);
assert.ok(account.traces.some(t=>t.runId===read('pdf-question-http').run.ai_run_id && t.status==='succeeded'));
console.log(JSON.stringify({status:'PASS',modules:['shared-knowledge-questions','pdf-knowledge','trade-collaboration','trade-versions'],
  actualHttpAndNativeReadback:true,finalCleanServiceAndScreenshots:'SEPARATE_FINAL_CHECK',inferenceRequests:0}));
