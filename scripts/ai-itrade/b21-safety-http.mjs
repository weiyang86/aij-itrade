// Root-only current-source, permission, membership and explicit-grant transitions. No new inference.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { createB16RootHttp } from './b16-root-http.mjs';
import { root,directory,loadTestState } from './test-config.mjs';
import { createSessionTransport } from './b21-contract-tools/transport.mjs';
import { checkQuestionDenied } from './b21-contract-tools/http.mjs';
import { withTemporaryDenial } from './b21-contract-tools/temporary.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const file=resolve(root,'.artifacts/itrade-test/B21-reference.json'),ref=JSON.parse(readFileSync(file,'utf8'));
assert.equal(JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test/B21-http.json'),'utf8')).status,'PASS');
const h=await createB9TestHttp(),a=await createB16RootHttp(),{values}=loadTestState(),checks=[],cleanup=[];
let stage='exact-original-idempotency',seq=0;
const saveRef=()=>writeFileSync(file,JSON.stringify(ref,null,2),{mode:0o600});
const originalSlots=async()=>(await h.sql("SELECT count(q.id)::int n FROM ai_evaluation_budget_run b JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id WHERE b.kind='application' AND b.run_key='application:2026-11'")).rows[0].n;
const run=async()=>{
  for(const i of[0,1,2,4])await h.login(i);
  const cache=JSON.parse(readFileSync(resolve(directory,'B9-http-sessions.json'),'utf8'));
  const t=createSessionTransport({apiUrl:values.NEXT_PUBLIC_API_URL,webOrigin:values.WEB_URL,clients:Object.fromEntries([0,1,2,4].map(i=>[String(i),{cookie:cache.cookies[h.actor(i).id]}]))});
  const get=(actor,path,expected=200,options)=>t.client(String(actor),'b21safe_'+(++seq),path,expected,options);
  const post=(actor,path,body,expected=201)=>h.client(actor,'b21safe_'+(++seq),path,expected,{method:'POST',body});
  const query='?enterpriseId='+ref.enterpriseId,qp='/client/plugins/ai-itrade/indexed-knowledge-questions';
  const before=await originalSlots();
  // These exact original intents already have terminal results and original reservation records.
  // Replays are not replacement calls; unchanged original ledger count is asserted immediately.
  for(const [key,i]of[['privateQuestion',0],['sharedQuestion',1]]){
    const q=ref[key];
    const repeated=(await post(i,qp+'/questions',q.body)).data;assert.equal(repeated.question.id,q.id);
    await post(i,qp+'/questions',{...q.body,query:q.body.query+' changed'},409);
  }
  const p='/client/plugins/ai-itrade/marketing-tasks/'+ref.recordId+'/plan-generations';
  const copy=(await post(0,p,ref.linkedGeneration.body)).data;assert.equal(copy.generation.id,ref.linkedGeneration.id);
  await post(0,p,{...ref.linkedGeneration.body,planRevision:ref.planRevision-1},409);
  assert.equal(await originalSlots(),before);checks.push({status:'PASS',name:'same-original-intents-and-different-input-409-no-new-model-slots',before,after:before});
  stage='query-permission';const shared=ref.acceptanceReference.questions.find(q=>q.source.kind==='shared');assert.ok(shared);
  const permission=(await h.sql(`SELECT rp.id FROM client_workspace_membership m JOIN client_workspace_role_permission rp ON rp.role_id=m.role_id AND rp.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=rp.permission_id AND p.status='active' AND p.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL AND p.code='workspace.knowledge.query'`,[h.actor(1).id,ref.workspaceId])).rows;
  assert.equal(permission.length,1);
  await withTemporaryDenial(h,{kind:'queryPermission',id:permission[0].id,authorization:'ROOT_ONLY_ORIGINAL_GUARDED_SQL'},async()=>{
    checks.push(await checkQuestionDenied({h:t,row:shared,enterpriseId:ref.enterpriseId,workspaceId:ref.workspaceId,expected:403,historyExpected:403}));
  },cleanup);
  stage='membership';
  const member=(await h.sql("SELECT id FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2 AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL",[h.actor(1).id,ref.workspaceId])).rows;assert.equal(member.length,1);
  await withTemporaryDenial(h,{kind:'membership',id:member[0].id,authorization:'ROOT_ONLY_ORIGINAL_GUARDED_SQL'},async()=>{
    checks.push(await checkQuestionDenied({h:t,row:shared,enterpriseId:ref.enterpriseId,workspaceId:ref.workspaceId,expected:403,historyExpected:403}));
  },cleanup);
  stage='query-only-no-model-no-file';
  const index=(await get(2,qp+'/indexes'+query+'&pageSize=100')).data;assert.ok(index.items.some(v=>v.id===ref.shared.indexId));
  // This existing synthetic account actually has execution authority. The initial mistaken
  // no-execute probe consumed the fourth authorized slot; preserve its real Run and do not retry.
  const incidental=(await get(2,qp+'/questions/cmx56p23g006tnfmvnldcgzz4'+query)).data;
  ref.incidentalQuestion={id:incidental.question.id,result:incidental,reason:'Acceptance account was incorrectly assumed query-only; actual existing execution rights allowed one extra real request.'};saveRef();
  const execution=(await h.sql(`SELECT rp.id FROM client_workspace_membership m JOIN client_workspace_role_permission rp ON rp.role_id=m.role_id AND rp.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=rp.permission_id AND p.status='active' AND p.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL AND p.code='workspace.ai.execute'`,[h.actor(2).id,ref.workspaceId])).rows;assert.equal(execution.length,1);
  await withTemporaryDenial(h,{kind:'queryPermission',id:execution[0].id,authorization:'ROOT_ONLY_ORIGINAL_GUARDED_SQL'},async()=>{
    await get(2,qp+'/indexes'+query+'&pageSize=100');
    await post(2,qp+'/questions',{enterpriseId:ref.enterpriseId,indexId:ref.shared.indexId,query:'Explain synthetic payment terms.',requestKey:'b21-no-execute-denied-'+randomUUID()},403);
  },cleanup);
  assert.ok(ref.sharedQuestion.result.inputChunks.every(c=>c.fileId===null&&c.fileChecksum===null),'Shared text must not confer author file authority');
  checks.push({status:'PASS',name:'query-only-index-access-does-not-grant-model-or-original-file-access'});
  stage='same-source-index-rebuild-history';
  const old=ref.privateQuestion;
  ref.safetyIntent??={};ref.safetyIntent.rebuild??={enterpriseId:ref.enterpriseId,source:ref.privatePdf.source,expectedIndexVersion:old.result.index.indexVersion,requestKey:'b21-native-history-rebuild-'+randomUUID()};saveRef();
  const rebuilt=(await post(0,'/client/plugins/ai-itrade/knowledge-index/builds',ref.safetyIntent.rebuild)).data;
  assert.equal(rebuilt.state,'ready');assert.notEqual(rebuilt.id,old.indexId);
  const oldRead=(await get(0,qp+'/questions/'+old.id+query)).data;assert.equal(oldRead.index.id,old.indexId);assert.equal(oldRead.question.status,'answered');
  await get(0,qp+'/questions/'+old.id+'/citations/'+old.result.inputChunks[0].id+query);
  ref.rebuiltPrivateIndex=rebuilt.id;saveRef();checks.push({status:'PASS',name:'new-active-index-does-not-rebind-or-break-valid-old-immutable-question-citations',old:old.indexId,current:rebuilt.id});
  stage='original-shared-publication-withdrawal';
  const request=(await get(0,'/client/plugins/ai-itrade/knowledge-sharing/requests/'+ref.shared.requestId+query)).data;
  ref.safetyIntent.withdraw??={enterpriseId:ref.enterpriseId,expectedRevision:request.revision,idempotencyKey:'b21-shared-withdraw-'+randomUUID(),reason:'B21 synthetic acceptance: current publication withdrawal denies old question and references.'};saveRef();
  await post(0,'/client/plugins/ai-itrade/knowledge-sharing/requests/'+ref.shared.requestId+'/withdraw',ref.safetyIntent.withdraw);
  checks.push(await checkQuestionDenied({h:t,row:shared,enterpriseId:ref.enterpriseId,workspaceId:ref.workspaceId}));
  ref.shared.withdrawnByOriginalOwner=true;saveRef();
  stage='export-explicit-grant-current-check';
  const actorId=a.fixture.admins.nativeTarget.id;
  const grant=(await h.sql("SELECT row_to_json(g)::jsonb snapshot FROM admin_workspace_grant g WHERE sys_user_id=$1 AND workspace_id=$2 AND namespace='ai-itrade:test' AND status='active' AND deleted_at IS NULL",[actorId,ref.workspaceId])).rows;assert.equal(grant.length,1);
  const prior=grant[0].snapshot;const changed=(await h.sql("UPDATE admin_workspace_grant g SET status='suspended' WHERE id=$1 AND row_to_json(g)::jsonb=$2::jsonb RETURNING row_to_json(g)::jsonb snapshot",[prior.id,JSON.stringify(prior)])).rows;assert.equal(changed.length,1);
  try{
    for(const suffix of ['export-directory','export?'+new URLSearchParams({...ref.auditSelectors,resourceId:'b21-no-such-record'})]){
      const response=await a.http({actor:'admins.nativeTarget',name:'b21grant_'+(++seq),path:'/admin/plugins/ai-itrade/business-audit/marketing-campaign/'+suffix});
      if(suffix==='export-directory'){assert.equal(response.status,200);assert.deepEqual(response.envelope.data.enterprises,[]);}
      else{assert.equal(response.status,404);assert.equal(response.envelope.data,null);assert.equal(response.headers['content-disposition'],undefined);}
    }
  }finally{
    assert.equal((await h.sql('UPDATE admin_workspace_grant g SET status=$2 WHERE id=$1 AND row_to_json(g)::jsonb=$3::jsonb',[prior.id,prior.status,JSON.stringify(changed[0].snapshot)])).rowCount,1);
    assert.deepEqual((await h.sql('SELECT row_to_json(g)::jsonb snapshot FROM admin_workspace_grant g WHERE id=$1',[prior.id])).rows,[{snapshot:prior}]);
  }
  checks.push({status:'PASS',name:'original-enterprise-grant-revocation-rechecks-export-and-directory-no-restored-history'});
  assert.equal(await originalSlots(),before);return {status:'PASS',checks,cleanup,requests:[...h.requests,...t.requests,...a.calls],newModelRequests:0};
};
try{const result=await run();writeFileSync(resolve(root,'.artifacts/itrade-test/B21-safety-http.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:'PASS',checks:checks.length,requests:result.requests.length,newModelRequests:0,cleanup}));}
catch(e){const result={status:'FAIL',stage,reason:String(e.message).slice(0,450),checks,cleanup,newModelRequests:0};writeFileSync(resolve(root,'.artifacts/itrade-test/B21-safety-http.json'),JSON.stringify(result,null,2),{mode:0o600});console.error(JSON.stringify(result));process.exitCode=1;}
