// Root-only target-guarded temporary synthetic-state probes, exact compensation in finally.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB9TestHttp(), a=h.fixture.enterprises[0];
const reference=JSON.parse(readFileSync(resolve(h.directory,'B14-pdf-reference.json'),'utf8'));
assert.equal(reference.instanceId,h.owner.instanceId);assert.equal(reference.projectId,h.projectId);
const first=reference.imports[0],base='/client/plugins/ai-itrade/pdf-knowledge/imports',qs='?enterpriseId='+a.id;
const checks=[];let stage='ready';
const pass=name=>checks.push({name,status:'PASS'});
async function probe(name,select,change,restore,check) {
  const {rows}=await h.sql(select.sql,select.args);assert.equal(rows.length,1);const before=rows[0];
  await h.sql(change.sql,change.args);
  try {await check();pass(name);}finally {await h.sql(restore.sql,restore.args(before));}
  await h.client(0,name+'_restored',base+'/'+first.item.id+'/source'+qs,200);
}
try {
  await h.anonymous('pdf_security_ready','/ready',200);await h.login(0);
  const file=first.item.file.id,doc=first.item.documentId;
  stage='current-file-and-source-lifecycle';
  await probe('pdf_file_deleted',
    {sql:'SELECT deleted_at FROM file_asset WHERE id=$1 AND deleted_at IS NULL',args:[file]},
    {sql:'UPDATE file_asset SET deleted_at=clock_timestamp() WHERE id=$1 AND deleted_at IS NULL',args:[file]},
    {sql:'UPDATE file_asset SET deleted_at=$2 WHERE id=$1',args:v=>[file,v.deleted_at]}, async()=>{
      await h.client(0,'pdf_deleted_source',base+'/'+first.item.id+'/source'+qs,[403,404]);
      const list=(await h.client(0,'pdf_deleted_excluded_list',base+qs,200)).data;assert.ok(!list.items.some(i=>i.id===first.item.id));
    });
  await probe('pdf_file_project',
    {sql:'SELECT project_id FROM file_asset WHERE id=$1 AND project_id=$2',args:[file,'ai-itrade']},
    {sql:'UPDATE file_asset SET project_id=$2 WHERE id=$1',args:[file,'synthetic-other-project']},
    {sql:'UPDATE file_asset SET project_id=$2 WHERE id=$1',args:v=>[file,v.project_id]}, async()=>{
      await h.client(0,'pdf_other_project_source',base+'/'+first.item.id+'/source'+qs,403);
    });
  await probe('pdf_source_inactive',
    {sql:"SELECT status FROM ai_knowledge_document WHERE id=$1 AND status='active'",args:[doc]},
    {sql:"UPDATE ai_knowledge_document SET status='inactive' WHERE id=$1",args:[doc]},
    {sql:'UPDATE ai_knowledge_document SET status=$2 WHERE id=$1',args:v=>[doc,v.status]},async()=>{
      await h.client(0,'pdf_inactive_source',base+'/'+first.item.id+'/source'+qs,404);
      await h.client(0,'pdf_inactive_replay',base,404,{method:'POST',body:first.input});
    });
  stage='current-membership-and-manage-grant';
  await probe('pdf_member_disabled',
    {sql:"SELECT status FROM client_workspace_membership WHERE workspace_id=$1 AND member_id=$2 AND status='active'",args:[a.workspaceId,h.actor(0).id]},
    {sql:"UPDATE client_workspace_membership SET status='disabled' WHERE workspace_id=$1 AND member_id=$2",args:[a.workspaceId,h.actor(0).id]},
    {sql:'UPDATE client_workspace_membership SET status=$3 WHERE workspace_id=$1 AND member_id=$2',args:v=>[a.workspaceId,h.actor(0).id,v.status]},async()=>{
      await h.client(0,'pdf_disabled_member_source',base+'/'+first.item.id+'/source'+qs,403);
    });
  const {rows:[grant]}=await h.sql(`SELECT rp.id FROM client_workspace_role_permission rp JOIN client_workspace_permission p ON p.id=rp.permission_id
    JOIN client_workspace_membership m ON m.role_id=rp.role_id WHERE m.workspace_id=$1 AND m.member_id=$2 AND p.code='workspace.knowledge.manage' AND rp.deleted_at IS NULL`,[a.workspaceId,h.actor(0).id]);assert.ok(grant);
  await probe('pdf_manage_revoked',
    {sql:'SELECT deleted_at FROM client_workspace_role_permission WHERE id=$1 AND deleted_at IS NULL',args:[grant.id]},
    {sql:'UPDATE client_workspace_role_permission SET deleted_at=clock_timestamp() WHERE id=$1 AND deleted_at IS NULL',args:[grant.id]},
    {sql:'UPDATE client_workspace_role_permission SET deleted_at=$2 WHERE id=$1',args:v=>[grant.id,v.deleted_at]},async()=>{
      await h.client(0,'pdf_revoked_manage_source',base+'/'+first.item.id+'/source'+qs,403);
      await h.client(0,'pdf_revoked_manage_replay',base,403,{method:'POST',body:first.input});
    });
  stage='concurrency-and-immutability';
  const concurrent={...first.input,documentCode:'b14pdf-'+reference.token+'-concurrent',idempotencyKey:'b14pdf:'+reference.token+':concurrent'};
  const results=await Promise.all([1,2].map(n=>h.client(0,'pdf_concurrent_'+n,base,201,{method:'POST',body:concurrent})));
  assert.equal(results[0].data.id,results[1].data.id);assert.equal(results.filter(r=>!r.data.idempotentReplay).length,1);
  assert.equal((await h.sql('SELECT id FROM ai_knowledge_document WHERE document_code=$1',[concurrent.documentCode])).rowCount,1);
  await assert.rejects(h.sql('UPDATE ai_itrade_pdf_knowledge_import SET source_revision=source_revision WHERE id=$1',[first.item.id]),e=>e.code==='P0001');
  pass('concurrent_same_key_single_original_document_and_immutable_page_metadata');
  writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-security-http.json'),JSON.stringify({status:'PASS',checks,requests:h.requests,temporarySyntheticStateRestored:true},null,2));
  console.log(JSON.stringify({status:'PASS',checks:checks.length,requests:h.requests.length}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B14-pdf-security-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,checks,requests:h.requests},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;}
