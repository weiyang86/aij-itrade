// Root-only readback of two retained real HTTP attempts. Does not repeat auth, mutations or faults.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
const h=await createB9TestHttp(),artifact=name=>resolve(h.root,'.artifacts/itrade-test',name);
const first=JSON.parse(readFileSync(artifact('B15-B-http-attempt1.json'),'utf8'));
const second=JSON.parse(readFileSync(artifact('B15-B-http-attempt2.json'),'utf8'));
const cleanup=JSON.parse(readFileSync(artifact('B15-B-http-cleanup.json'),'utf8'));
assert.equal(first.stage,'original_audit_transaction_failure');assert.equal(first.checks.length,4);
assert.equal(second.stage,'logout_relogin_and_persistent_read');assert.equal(second.checks.length,5);
assert.ok(first.checks.every(x=>x.status==='PASS')&&second.checks.every(x=>x.status==='PASS'));
assert.ok(second.requests.every(x=>x.pass));
for(const name of ['b15_logout','b15_old_session_rejected','b15_relogin_read'])assert.ok(second.requests.some(r=>r.name===name&&r.pass));
assert.ok(cleanup.cleanup.every(x=>x.status==='REMOVED_EXACT'));
for(const key of ['grantMarked','permissionRemoved','memberMarked','accountStopped'])assert.equal(cleanup[key],false);
for(const attempt of [first,second])for(const object of attempt.cleanup){
 assert.equal((await h.sql("SELECT oid FROM pg_proc WHERE proname=$1",[object.objectName])).rowCount,0);
 assert.equal((await h.sql("SELECT oid FROM pg_trigger WHERE tgname=$1",[object.objectName])).rowCount,0);
}
const requests=[...first.requests.filter(r=>r.pass),...second.requests],audits=[];
for(const request of requests.filter(r=>r.path.startsWith('/admin/plugins/ai-itrade/enterprise-ledger')&&[200,403,404,503].includes(r.status))){
 const originalRbac=request.name==='b15_view_permission_revoked';
 const rows=(await h.sql("SELECT module,action,status FROM audit_log WHERE request_summary->>'correlationId'=$1 AND ((module='ai-itrade-admin' AND action LIKE 'enterprise-ledger.%') OR ($2 AND module='rbac' AND action='permission_denied'))",[request.correlationId,originalRbac])).rows;
 assert.deepEqual(rows.map(row=>row.status),[request.status===200?'success':'failed'],request.name);
 audits.push({correlationId:request.correlationId,...rows[0]});
}
const runtime=JSON.parse(readFileSync(artifact('runtime.json'),'utf8'));
assert.equal(runtime.sourceSha,'5fd705a89de1f3bb4ad7051f42a38a6e7ece42a0');
const result={status:'PASS',sourceSha:runtime.sourceSha,checks:[...second.checks,{name:'real_logout_old_session_401_relogin_readback_and_per_request_original_audit',status:'PASS'}],requests,audits,cleanup,
 retainedFailures:['B15-B-http-attempt1.json','B15-B-http-attempt2.json'],
 harnessCorrections:['First fault targeted business module; fixed to Admin module and proved real503 rollback.','Second aggregate assertion incorrectly required service audit for authentication-guard401; replaced by exact per-CID original owner audit checks. Original global RBAC permission_denied is checked in its own module. No product expectation changed.'],
 export:'NOT_OPEN_NO_TRUSTED_CONTRACT',modelRequests:0,nonemptySecondPage:'21-row target contract tested; actual pages SQL-matched current records without creating extra accounts'};
writeFileSync(artifact('B15-B-http.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:'PASS',checks:result.checks.length,requests:requests.length,audits:audits.length,sourceSha:runtime.sourceSha}));
