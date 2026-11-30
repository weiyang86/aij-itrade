// Original trade owner support proof for the B14 comparison/restore UI. No new API/model.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB9TestHttp(),a=h.fixture.enterprises[0],b=h.fixture.enterprises[1],base='/client/plugins/ai-itrade/trade-documents';
const hash=value=>createHash('sha256').update(value).digest('hex'),checks=[];
let stage='ready',record;
const pass=name=>checks.push({name,status:'PASS'});
try{
 await h.anonymous('versions_ready','/ready',200);for(const actor of [0,2,5])await h.login(actor);
 stage='saved-original-versions';
 record=(await h.client(0,'versions_create_v1',base,201,{method:'POST',body:{enterpriseId:a.id,sourceMode:'text',step:3,
   draft:{documentType:'invoice',text:'B14 synthetic invoice. Amount USD 100. Delivery: ten days.',fields:[{id:'amount',label:'合成金额',value:'100',provenance:'manual'}]}}})).data;
 const path=base+'/'+record.id,qs='?enterpriseId='+a.id;
 record=(await h.client(0,'versions_save_v2',path,200,{method:'PATCH',body:{enterpriseId:a.id,expectedRevision:record.revision,step:3,
   draft:{...record.draft,text:'B14 synthetic invoice. Amount USD 120. Delivery: thirty days.',fields:[{id:'amount',label:'合成金额',value:'120',provenance:'manual'},
     {id:'delivery',label:'交付天数',value:'30',provenance:'manual'}]}}})).data;
 const before=(await h.client(0,'versions_read_v1_v2',path+'/versions'+qs,200)).data;assert.equal(before.length,2);
 const v1=before.find(v=>v.revision===1),v2=before.find(v=>v.revision===2);assert.ok(v1&&v2);
 const oldReport=(await h.client(0,'versions_report_v2',path+'/reports',201,{method:'POST',body:{enterpriseId:a.id,sourceRevision:2}})).data;
 assert.equal(oldReport.sourceRevision,2);assert.equal(oldReport.formatVersion,1);
 const oldBytes=(await h.client(0,'versions_old_report_bytes',path+'/reports/'+oldReport.id+'/export'+qs,200,{bytes:true})).buffer;
 pass('original_saved_two_versions_and_immutable_manual_report');
 stage='restore-old-as-new';
 record=(await h.client(0,'versions_restore_v1_as_v3',path,200,{method:'PATCH',body:{enterpriseId:a.id,expectedRevision:2,draft:v1.draft,step:v1.step}})).data;
 assert.equal(record.revision,3);assert.deepEqual(record.draft,v1.draft);
 const after=(await h.client(0,'versions_after_restore',path+'/versions'+qs,200)).data;
 assert.deepEqual(after.filter(v=>v.revision<=2),before);assert.equal(after.length,3);
 await h.client(0,'versions_stale_save_409',path,409,{method:'PATCH',body:{enterpriseId:a.id,expectedRevision:2,draft:v2.draft,step:v2.step}});
 const preserved=(await h.client(0,'versions_old_report_preserved',path+'/reports/'+oldReport.id+'/export'+qs,200,{bytes:true})).buffer;
 assert.equal(hash(preserved),hash(oldBytes));
 const newReport=(await h.client(0,'versions_report_v3',path+'/reports',201,{method:'POST',body:{enterpriseId:a.id,sourceRevision:3}})).data;
 assert.equal(newReport.sourceRevision,3);assert.equal(newReport.formatVersion,1);assert.equal(newReport.snapshot.recognition,undefined);assert.equal(newReport.snapshot.analysis,undefined);
 const newBytes=(await h.client(0,'versions_new_report_bytes',path+'/reports/'+newReport.id+'/export'+qs,200,{bytes:true})).buffer;
 assert.equal(JSON.parse(newBytes).snapshot.source.sourceRevision,3);
 pass('restore_creates_v3_old_versions_and_v2_report_bytes_unchanged_no_old_ai_state');
 stage='success-and-refusals';
 await h.anonymous('versions_anon',path+'/versions'+qs,401);
 await h.client(0,'versions_forged_enterprise',path+'/versions?enterpriseId='+b.id,403);
 for(const actor of [2,5]){
   await h.client(actor,'versions_cross_user_read_'+actor,path+'/versions'+qs,403);
   await h.client(actor,'versions_cross_user_write_'+actor,path,403,{method:'PATCH',body:{enterpriseId:a.id,expectedRevision:3,draft:v2.draft,step:3}});
   await h.client(actor,'versions_cross_user_report_'+actor,path+'/reports/'+newReport.id+'/export'+qs,403);
 }
 await h.login(0,true);
 assert.equal((await h.client(0,'versions_relogin_current',path+qs,200)).data.revision,3);
 assert.deepEqual((await h.client(0,'versions_relogin_history',path+'/versions'+qs,200)).data,after);
 const {rows:audits}=await h.sql("SELECT action,status,request_summary->>'correlationId' AS cid FROM audit_log WHERE module='ai-itrade-business' AND resource_id=$1 AND action IN ('trade-document.create','trade-document.update') ORDER BY created_at",[record.id]);
 assert.ok(audits.filter(x=>x.status==='success'&&x.cid?.startsWith(h.invocation)).length>=3);
 pass('anonymous_scope_refusals_409_relogin_and_original_correlation_audit');
 h.persist('B14-trade-versions-reference.json',{recordId:record.id,enterpriseId:a.id,currentRevision:3,versions:after,oldReportId:oldReport.id,oldReportSha256:hash(oldBytes),newReportId:newReport.id});
 writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-trade-versions-http.json'),JSON.stringify({status:'PASS',layer:'ORIGINAL_API_RESTORE_SUPPORT',realHttp:true,
   recordId:record.id,currentRevision:3,oldReportSha256:hash(oldBytes),checks,requests:h.requests,modelRequests:0,nativeComparison:'PENDING'},null,2));
 console.log(JSON.stringify({status:'PASS',layer:'ORIGINAL_API_RESTORE_SUPPORT',recordId:record.id,requests:h.requests.length}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-trade-versions-http-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,requests:h.requests,record},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;}
