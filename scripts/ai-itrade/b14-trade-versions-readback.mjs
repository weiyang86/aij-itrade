// Verify the actual native save, old snapshot bytes and assigned-member/revocation scope.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB9TestHttp(),r=JSON.parse(readFileSync(resolve(h.directory,'B14-trade-versions-reference.json'),'utf8'));
const native=JSON.parse(readFileSync(resolve(h.root,'.artifacts/itrade-test/B14-trade-versions-native.json'),'utf8'));
assert.equal(native.status,'PASS');assert.equal(native.recordId,r.recordId);assert.equal(r.instanceId,h.owner.instanceId);
const base='/client/plugins/ai-itrade/trade-documents/'+r.recordId,qs='?enterpriseId='+r.enterpriseId,checks=[];
let stage='native-save-readback',assigned=false;
const hash=value=>createHash('sha256').update(value).digest('hex'),pass=name=>checks.push({name,status:'PASS'});
async function snapshot(name){return(await h.client(0,name,base+'/collaboration'+qs,200)).data;}
async function revoke(name){const c=await snapshot(name+'_snapshot');return h.client(0,name,base+'/collaboration/members/'+h.actor(2).id,200,{method:'DELETE',body:{enterpriseId:r.enterpriseId,expectedRevision:c.revision}});}
try{
 await h.login(0);await h.login(2);
 const versions=(await h.client(0,'E_after_native_history',base+'/versions'+qs,200)).data;
 assert.equal(versions.length,4);assert.deepEqual(versions.filter(v=>v.revision<=3),r.versions);
 assert.deepEqual(versions.find(v=>v.revision===4).draft,r.versions.find(v=>v.revision===2).draft);
 const old=(await h.client(0,'E_old_report_after_native',base+'/reports/'+r.oldReportId+'/export'+qs,200,{bytes:true})).buffer;assert.equal(hash(old),r.oldReportSha256);
 const reports=(await h.client(0,'E_native_report_history',base+'/reports'+qs,200)).data;
 const v4=reports.items.find(i=>i.sourceRevision===4);assert.ok(v4);
 const exported=(await h.client(0,'E_native_report_bytes',base+'/reports/'+v4.id+'/export'+qs,200,{bytes:true})).buffer;
 const report=JSON.parse(exported);assert.equal(report.snapshot.source.sourceRevision,4);assert.deepEqual(report.snapshot.source.draft,versions.find(v=>v.revision===4).draft);
 assert.equal(report.formatVersion,1);assert.equal(report.snapshot.recognition,undefined);assert.equal(report.snapshot.analysis,undefined);
 await h.client(2,'E_unassigned_restore_refused',base,403,{method:'PATCH',body:{enterpriseId:r.enterpriseId,expectedRevision:4,draft:versions.find(v=>v.revision===1).draft,step:3}});
 pass('native_v4_matches_selected_v2_original_v1_v2_v3_and_old_report_bytes_unchanged');
 stage='ordinary-member-assigned-restore-and-revoke';
 const before=await snapshot('E_collaboration_before');assert.ok(!before.assignees.some(m=>m.memberId===h.actor(2).id));
 await h.client(0,'E_assign_user',base+'/collaboration/members/'+h.actor(2).id,200,{method:'PUT',body:{enterpriseId:r.enterpriseId,expectedRevision:before.revision}});assigned=true;
 const available=(await h.client(2,'E_assigned_history',base+'/versions'+qs,200)).data;
 const selected=available.find(v=>v.revision===1);assert.ok(selected);
 const saved=(await h.client(2,'E_assigned_restore_v1_as_v5',base,200,{method:'PATCH',body:{enterpriseId:r.enterpriseId,expectedRevision:4,draft:selected.draft,step:selected.step}})).data;
 assert.equal(saved.revision,5);assert.deepEqual(saved.draft,selected.draft);
 await h.client(2,'E_assignment_no_export_grant',base+'/reports/'+v4.id+'/export'+qs,403);
 await revoke('E_revoke_user');assigned=false;
 await h.client(2,'E_revoked_history_refused',base+'/versions'+qs,403);
 await h.client(2,'E_revoked_restore_refused',base,403,{method:'PATCH',body:{enterpriseId:r.enterpriseId,expectedRevision:5,draft:selected.draft,step:3}});
 await h.client(2,'E_revoked_report_refused',base+'/reports/'+v4.id+qs,403);
 await h.client(0,'E_stale_revision_after_collaboration',base,409,{method:'PATCH',body:{enterpriseId:r.enterpriseId,expectedRevision:4,draft:selected.draft,step:3}});
 const after=(await h.client(0,'E_final_history',base+'/versions'+qs,200)).data;assert.deepEqual(after.filter(v=>v.revision<=4),versions);
 pass('ordinary_assigned_restore_v5_no_export_added_revoke_next_read_write_report_refused');
 const {rows:audits}=await h.sql("SELECT action,status,request_summary->>'correlationId' AS cid FROM audit_log WHERE module='ai-itrade-business' AND resource_id=$1 AND action='trade-document.update' ORDER BY created_at",[r.recordId]);
 assert.ok(audits.some(a=>a.status==='success'&&a.cid===h.invocation+'_E_assigned_restore_v1_as_v5'));
 const lastOld=(await h.client(0,'E_old_report_final_byte_hash',base+'/reports/'+r.oldReportId+'/export'+qs,200,{bytes:true})).buffer;assert.equal(hash(lastOld),r.oldReportSha256);
 writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-trade-versions-readback.json'),JSON.stringify({status:'PASS',recordId:r.recordId,nativeSavedRevision:4,
   finalRevision:5,ordinaryAssigneeRevoked:true,oldReportSha256:r.oldReportSha256,nativeReportId:v4.id,checks,requests:h.requests,modelRequests:0},null,2));
 h.persist('B14-trade-versions-final-reference.json',{...r,currentRevision:5,nativeReportId:v4.id,ordinaryAssigneeRevoked:true});
 console.log(JSON.stringify({status:'PASS',recordId:r.recordId,nativeSavedRevision:4,finalRevision:5,requests:h.requests.length}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-trade-versions-readback-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,requests:h.requests},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;
}finally{if(assigned)await revoke('E_cleanup_revoke');}
