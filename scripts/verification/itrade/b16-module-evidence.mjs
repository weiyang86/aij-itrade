// Compose actual independent matrices without relabeling the first incomplete run as PASS.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync('.artifacts/itrade-test/'+name,'utf8'));
for(const [name,ids] of [['B16-D-live-core.json',['client-marketing','client-knowledge']],['B16-D-admin-core.json',['admin-core']]]) {
  const e=read(name);assert.equal(e.evidenceMode,'LIVE_HTTP');
  for(const id of ids)assert.equal(e.checks.find(x=>x.id===id)?.status,'PASS',name+':'+id);
}
for(const name of ['B16-owner-http.json','B16-authority-http.json','B16-regression-http.json']) {
  const e=read(name);assert.equal(e.status,'PASS',name);assert.ok(e.requests.length);
  if(name.includes('regression'))assert.ok(e.requests.every(x=>x.pass));
}
const native=read('B16-native-actions.json');assert.equal(native.status,'PASS');assert.equal(native.independentHumanApprovalClaimed,false);
for(const key of ['uiCreate','uiIndependentApprove','originalGrantAndLedger','reloginHistory','narrowReview'])assert.equal(native.admin[key],'PASS',key);
for(const key of ['logoutClearsPrivate','reloginMarketingApproved','reloginKnowledgeReturned','enterpriseAToBClearsOldRecord'])assert.equal(native.client[key],'PASS',key);
assert.equal(native.admin.escapeFocusReturn.status,'PASS');
const workers=read('B16-workers-final.json').result.workers.filter(x=>String(x.workspace).includes('B16'));
assert.equal(workers.length,5);assert.ok(workers.every(x=>x.liveness==='exited'&&x.terminalState==='released'&&x.state==='succeeded'));
const model=read('B16-model-accounting.json');assert.equal(model.status,'PASS');assert.equal(model.budget.newSlots,0);assert.equal(model.budget.cumulativeSlots,39);assert.equal(model.configuredRequestLimit,44);
for(const [path,steps] of [['IT-008-N/run-LgIF3p',['full-api-source-and-test-types','full-mounted-web-types','config-only-original-host-assembly']],['IT-008-O/run-eV8O0v',['api-types-after-original-policy-fix']]]) {
  const gate=JSON.parse(readFileSync('.artifacts/verification/'+path+'/report.json','utf8'));assert.equal(gate.status,'PASS');
  for(const id of steps)assert.equal(gate.steps.find(x=>x.id===id)?.effectiveExitCode,0,id);
}
const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const frozen='e0c5402bdb1ec8d416b680b24a4feded7ae1a084';
assert.equal(git(['diff','--name-only',frozen,'HEAD','--','apps','packages']),'');assert.equal(git(['diff','--name-only','--','apps','packages']),'');
console.log(JSON.stringify({status:'PASS',modules:['admin-enterprise-read-grant-review','client-original-business-review-center'],productCodeFrozen:frozen,newModelRequests:0,initialIncompleteToolRunsPreserved:true,finalCleanRuntimeSameHeadScreenshots:'SEPARATE_FINAL_SEAL'}));
