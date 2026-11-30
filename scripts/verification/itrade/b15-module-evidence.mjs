// Reuse the recorded real matrices and original full-type gate. No authentication, DB write or paid call.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync('.artifacts/itrade-test/'+name,'utf8'));
for(const name of['B15-A-http.json','B15-B-http.json','B15-C-http.json','B15-D-http.json','B15-CD-native-conflicts.json','B15-regression-http.json']){
 const e=read(name);assert.equal(e.status,'PASS',name);assert.ok(e.requests.length);assert.ok(e.requests.every(x=>x.pass),name);
}
for(const name of['B15-D-native-preferences.json','B15-D-native-identity.json','B15-CD-native-observed.json'])assert.equal(read(name).status,'PASS',name);
const native=read('B15-D-native-preferences.json');for(const locale of['zh','en','id','th','vi'])assert.ok(native.checks.some(x=>x.name==='locale-'+locale&&x.status==='PASS'));
const pending=native.checks.find(x=>x.name==='pending-real-save-focus');assert.equal(pending.realDatabaseRowLock,true);assert.equal(pending.observedBlocked,true);
const observed=read('B15-CD-native-observed.json');assert.equal(observed.sql.newModel.total,0);assert.equal(observed.sql.temporaryAuditFaults,0);
const workers=read('B15-workers-final.json').result.workers.filter(x=>String(x.workspace).includes('B15'));assert.ok(workers.length>=4);assert.ok(workers.every(x=>['succeeded','stopped'].includes(x.state)&&x.liveness==='exited'));
const model=read('B15-model-owner-readback.json');assert.equal(model.status,'PASS');assert.equal(model.budget.cumulativeSlots,39);assert.equal(model.configuredRequestLimit,44);assert.ok(BigInt(model.budget.usedAndReservedNanos)<=1000000000n);
const gate=JSON.parse(readFileSync('.artifacts/verification/IT-008-K/run-hFLzh3/report.json','utf8'));assert.equal(gate.status,'PASS');for(const id of['full-api-types','mounted-host-full-web-types','original-owner-and-registration-lint'])assert.equal(gate.steps.find(x=>x.id===id)?.effectiveExitCode,0);
const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
assert.equal(git(['diff','--name-only','1461b00','HEAD','--','apps','packages']),'','A product change requires renewed applicable checks');assert.equal(git(['diff','--name-only','--','apps','packages']),'');
for(const label of['catalog','enterprise-ledger','plugin-settings','personal-settings'])for(const width of[1440,390])assert.ok(existsSync('.artifacts/itrade-test/screenshots/B15-'+label+'-'+width+'.png'));
console.log(JSON.stringify({status:'PASS',modules:['industry-catalog','enterprise-ledger','plugin-settings','personal-preferences'],actualHttpNativeAndOriginalTypeGate:true,productCodeUnchangedSince:'1461b00',newInferenceRequests:0,finalCleanServiceAndSameHeadScreenshots:'SEPARATE_FINAL_SEAL'}));
