// Root-only original sessions and target-protected temporary denials. Never submits or refreshes a model.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { createB16RootHttp } from './b16-root-http.mjs';
import { root, directory, loadTestState } from './test-config.mjs';
import { createSessionTransport } from './b21-contract-tools/transport.mjs';
import { loadSources } from './b21-contract-tools/sources.mjs';
import { runReadOnlyHttp, checkQuestionDenied, checkGenerationDenied } from './b21-contract-tools/http.mjs';
import { withTemporaryDenial } from './b21-contract-tools/temporary.mjs';
import { runAuditExportHttp } from './b21-contract-tools/audit.mjs';
const resumeAudit=process.argv[3]==='--resume-audit';
assert.deepEqual(process.argv.slice(2), resumeAudit?['--execute','--resume-audit']:['--execute']);
const refPath=resolve(root,'.artifacts/itrade-test/B21-reference.json'),ref=JSON.parse(readFileSync(refPath,'utf8'));
const h=await createB9TestHttp(), admin=await createB16RootHttp(), {values}=loadTestState(), cleanup=[],checks=[];
let stage='sessions',seq=0,transport;
const actor=n=>String(n);
const snapshot = value => writeFileSync(resolve(root,'.artifacts/itrade-test/B21-http.json'),JSON.stringify(value,null,2),{mode:0o600});
try {
  for(const i of [0,1,4])await h.login(i);
  const cache=JSON.parse(readFileSync(resolve(directory,'B9-http-sessions.json'),'utf8'));
  transport=createSessionTransport({apiUrl:values.NEXT_PUBLIC_API_URL,webOrigin:values.WEB_URL,
    clients:Object.fromEntries([0,1,4].map(i=>[String(i),{cookie:cache.cookies[h.actor(i).id]}]))});
  const sources=loadSources(root);
  const questions=[['privateQuestion',0],['sharedQuestion',1]].map(([key,n])=>{
    const q=ref[key];assert.ok(q?.id);return {actor:actor(n),questionId:q.id,indexId:q.indexId,source:q.result.index.source,
      query:q.result.query,workspaceId:ref.workspaceId,requirePdf:n===0,crossActor:actor(n===0?1:0),genericReadExpected:404,
      chunkIds:q.result.inputChunks.map(c=>c.id)};
  });
  stage='actual-canonical-generations';
  const legacyList=(await h.client(0,'b21_original_list','/client/plugins/ai-itrade/marketing-generation/'+ref.recordId+'?enterpriseId='+ref.enterpriseId,200)).data;
  const old=legacyList.items.find(v=>v.id!==ref.linkedGeneration.id&&v.resultRevision>0); // This task may have no legacy run; find another authorized original task below.
  const linkedDetail=(await h.client(0,'b21_linked_detail','/client/plugins/ai-itrade/marketing-tasks/'+ref.recordId+'/plan-generations/'+ref.linkedGeneration.id+'?enterpriseId='+ref.enterpriseId,200)).data;
  const generations=[{actor:actor(0),recordId:ref.recordId,generationId:ref.linkedGeneration.id,revision:linkedDetail.generation.resultRevision,
    expectedResultRevision:linkedDetail.generation.resultRevision,planBinding:linkedDetail.planBinding}];
  if(old)generations.push({actor:actor(0),recordId:ref.recordId,generationId:old.id,revision:old.resultRevision,legacy:true});
  else {
    const legacy=(await h.sql(`SELECT g.id,g.record_id,g.result_revision FROM ai_itrade_marketing_generation g
      JOIN ai_itrade_scoped_record r ON r.id=g.record_id WHERE g.project_id=$1 AND g.enterprise_id=$2
      AND r.owner_member_id=$3 AND g.result_revision>0 AND NOT EXISTS(SELECT 1 FROM ai_itrade_marketing_generation_plan_binding b WHERE b.generation_id=g.id) ORDER BY g.created_at DESC LIMIT 1`,[ref.projectId,ref.enterpriseId,h.actor(0).id])).rows[0];
    assert.ok(legacy);generations.push({actor:actor(0),recordId:legacy.record_id,generationId:legacy.id,revision:legacy.result_revision,legacy:true});
  }
  const normalized={enterpriseId:ref.enterpriseId,workspaceId:ref.workspaceId,crossEnterpriseId:ref.enterpriseB,questions,generations};
  if(resumeAudit){
    const previous=JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test/B21-http.json'),'utf8'));
    assert.equal(previous.stage,'audit-same-range');assert.ok(previous.checks.length>=4&&previous.checks.every(c=>c.status==='PASS'));
    checks.push(...previous.checks);cleanup.push(...previous.cleanup);checks.push({status:'PASS',name:'reuse-original-completed-live-read-and-denial-evidence',requests:previous.requests.length});
  } else {
  stage='producer-driven-read-matrix';checks.push(await runReadOnlyHttp({h:transport,reference:normalized,sourceRoot:root,sources}));
  stage='source-immediate-denial';
  for(const row of questions) {
    await withTemporaryDenial(h,{kind:'source',id:row.source.documentId,authorization:'ROOT_ONLY_ORIGINAL_GUARDED_SQL'},async()=>{
      checks.push(await checkQuestionDenied({h:transport,row,enterpriseId:ref.enterpriseId,workspaceId:ref.workspaceId}));
    },cleanup);
  }
  const source=ref.plan.plan.sources[0];assert.ok(source);
  await withTemporaryDenial(h,{kind:'source',id:source.documentId,authorization:'ROOT_ONLY_ORIGINAL_GUARDED_SQL'},async()=>{
    checks.push(await checkGenerationDenied({h:transport,row:generations[0],enterpriseId:ref.enterpriseId,allowDeniedEdit:true}));
  },cleanup);
  }
  stage='audit-same-range';const base='/admin/plugins/ai-itrade/business-audit';
  const send=async(actorName,path,expected=200)=>{
    const r=await admin.http({actor:actorName,name:'b21audit_'+(++seq),path});
    assert.ok((Array.isArray(expected)?expected:[expected]).includes(r.status),'Audit '+r.status+' expected '+expected);
    if(r.status>=400){assert.equal(r.envelope.data,null);assert.equal(r.headers['content-disposition'],undefined);}
    return {data:r.envelope.data,response:{headers:new Headers(r.headers)}};
  };
  const selectors={enterpriseId:ref.enterpriseId,from:'2026-11-24T00:00:00.000Z',to:new Date().toISOString()};
  // Existing designated audit identity has campaign and lead permissions only; no marketing/trade expansion.
  for(const kind of ['marketing-campaign','marketing-task-lead']) {
    const list=(await send('admins.nativeTarget',base+'/'+kind+'?'+new URLSearchParams({...selectors,pageSize:'1'}))).data;
    assert.ok(list.items.length); const exact={...selectors,resourceId:list.items[0].resourceId,correlationId:list.items[0].correlationId};
    checks.push(await runAuditExportHttp({request:(path,expected)=>send('admins.nativeTarget',path,expected),kind,selectors:exact,sources}));
  }
  const exportPath=base+'/marketing-campaign/export?'+new URLSearchParams({...selectors,resourceId:'b21-no-such-record'});
  await send('anonymous',exportPath,401);await send('clients.author',exportPath,401);
  await send('admins.outsider',exportPath,403);
  await send('admins.nativeTarget',base+'/marketing-task/export?'+new URLSearchParams(selectors),403);
  await send('admins.nativeTarget',base+'/trade-document/export?'+new URLSearchParams(selectors),403);
  await send('admins.nativeTarget',base+'/marketing-campaign/export?'+new URLSearchParams({...selectors,enterpriseId:ref.enterpriseB}),404);
  await send('admins.nativeTarget',base+'/marketing-campaign/export?'+new URLSearchParams({...selectors,workspaceId:ref.workspaceId}),400);
  const empty=(await send('admins.nativeTarget',exportPath)).data;assert.equal(empty.total,0);assert.equal(empty.csv.split('\r\n').length,2);
  const feature=JSON.parse(readFileSync(resolve(root,'.artifacts/itrade-test/B21-audit-export-fixture.json'),'utf8'));
  const links=(await h.sql('SELECT * FROM sys_role_permission WHERE role_id=$1',[feature.roleId])).rows;
  assert.equal(links.length,1);const link=links[0];
  assert.equal((await h.sql('DELETE FROM sys_role_permission WHERE id=$1 AND role_id=$2 AND permission_id=$3',[link.id,link.role_id,link.permission_id])).rowCount,1);
  try {
    await send('admins.nativeTarget',base+'/marketing-campaign/enterprises',200);
    await send('admins.nativeTarget',exportPath,403);
    await send('admins.nativeTarget',base+'/marketing-campaign/export-directory',403);
  } finally {
    assert.equal((await h.sql('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)',[link.id,link.role_id,link.permission_id])).rowCount,1);
    assert.deepEqual((await h.sql('SELECT * FROM sys_role_permission WHERE id=$1',[link.id])).rows,[link]);
  }
  const fault='b21_export_'+Date.now().toString(16);
  await h.sql(`CREATE FUNCTION public.${fault}() RETURNS trigger LANGUAGE plpgsql AS $b21$ BEGIN IF NEW.module='ai-itrade-admin' AND NEW.action='ledger.audit-export' AND NEW.status='success' THEN RAISE EXCEPTION 'B21_SYNTHETIC_AUDIT_FAILURE'; END IF; RETURN NEW; END; $b21$`);
  await h.sql(`CREATE TRIGGER ${fault} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fault}()`);
  try {await send('admins.nativeTarget',exportPath,503);}
  finally {await h.sql(`DROP TRIGGER ${fault} ON public.audit_log`);await h.sql(`DROP FUNCTION public.${fault}()`);}
  await send('admins.nativeTarget',exportPath,200);
  checks.push({status:'PASS',name:'audit-explicit-export-AND-domain-AND-grant-identity-refusals-and-real-empty-CSV'});
  ref.acceptanceReference=normalized;ref.auditSelectors=selectors;writeFileSync(refPath,JSON.stringify(ref,null,2),{mode:0o600});
  snapshot({status:'PASS',stage,checks,requests:[...h.requests,...transport.requests,...admin.calls],cleanup,newModelRequests:0});
  console.log(JSON.stringify({status:'PASS',checks:checks.length,requests:h.requests.length+transport.requests.length+admin.calls.length,newModelRequests:0,cleanup}));
} catch(error){snapshot({status:'FAIL',stage,reason:String(error.message).slice(0,500),checks,requests:[...h.requests,...(transport?.requests??[]),...admin.calls],cleanup,newModelRequests:0});console.error(JSON.stringify({status:'FAIL',stage,reason:String(error.message).slice(0,500),cleanup}));process.exitCode=1;}
