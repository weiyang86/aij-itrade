// Assemble actual completed flow evidence, without issuing requests or changing any business state.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2),['--read-only']);
const read=name=>JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test',name),'utf8'));
const files=['B21-native-question-private.json','B21-native-question-shared.json','B21-native-plan-copy.json','B21-native-review.json','B21-native-client.json','B21-native-audit.json'];
const flows=files.map(file=>({file,...read(file)}));assert.ok(flows.every(x=>x.status==='PASS'));
for(const f of ['B21-http.json','B21-safety-http.json'])assert.equal(read(f).status,'PASS');
const model=read('B21-model-accounting.json');assert.equal(model.status,'PASS');assert.equal(model.newModelRequests,4);assert.equal(model.cumulativeSlots,48);
assert.ok(BigInt(model.newFeesNanos)<=50000000n);assert.equal(model.originalHistoryUnknownAndReservationsPreserved,true);
assert.equal(model.traces.length,4);assert.ok(model.traces.every(t=>t.status==='succeeded'&&t.traceStatus==='succeeded'&&t.providerAttempted&&t.traceId));
for(const runId of flows.slice(0,3).map(v=>v.runId))assert.ok(model.traces.some(t=>t.runId===runId));
const result={status:'PASS',evidence:'REAL_NATIVE_FORMS_CONTROLS_SAVED_VERSIONS_AND_DOWNLOADS',flows,
  supplierFlows:3,incidentalFourthCall:model.incidentalFourthCall,sourceOfTruth:'original questions/copy/results/Run/Trace/audit owners',
  finalCleanRuntimeAndScreenshots:'REQUIRED_SEPARATELY_B21-final.json',newCallsByThisAssembler:0};
writeFileSync(resolve(root,'.artifacts/itrade-test/B21-native.json'),JSON.stringify(result,null,2),{mode:0o600});
console.log(JSON.stringify({status:'PASS',flows:flows.length,newModelRequests:model.newModelRequests,cumulativeSlots:48,newFeesNanos:model.newFeesNanos}));
