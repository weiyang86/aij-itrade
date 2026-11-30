// Root-only real SysUser HTTP/SQL acceptance. Only synthetic exact-marker fault transitions; no model execution.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
import {withTestDatabase} from './test-database.mjs';
import {transaction,temporaryAuditFault} from './b11-publication-acceptance/temporary.mjs';
const resume=process.argv[2]==='--resume-audit';assert.ok(resume||process.argv[2]==='--execute');assert.equal(process.argv.length,3);
const h=await createB9TestHttp(),base=readSyntheticCredentials(),p='/admin/plugins/ai-itrade/enterprise-ledger',checks=[],cleanup=[];
const previous=resume?JSON.parse(readFileSync(resolve(h.root,'.artifacts/itrade-test/B15-B-http-failure.json'),'utf8')):null;
if(previous){assert.equal(previous.stage,'original_audit_transaction_failure');assert.equal(previous.checks.length,4);assert.ok(previous.checks.every(c=>c.status==='PASS'));checks.push(...previous.checks.map(c=>({...c,reusedFrom:'B15-B-http-failure.json'})));}
const validate=await import(new URL('../../apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/validate.ts',import.meta.url));
const code='plugin.ai-itrade.enterprise-ledger.view',second=base.admins[1],stamp=new Date().toISOString();
let stage='ready',token1,login1Count=0,grantRow,permissionRow,grantMarked=false,permissionRemoved=false,memberMarked=false,accountStopped=false,fault;
const pass=name=>checks.push({name,status:'PASS'});
async function admin1(name,path,expected,options={}){
 if(!token1){const r=await h.anonymous('b15_admin1_login_'+(++login1Count),'/auth/login',200,{method:'POST',body:{username:second.username,password:second.password}});token1=r.data.accessToken;assert.ok(token1);}
 return h.anonymous(name,path,expected,{...options,headers:{authorization:'Bearer '+token1,...options.headers}});
}
async function exactMutation(operation){return transaction(withTestDatabase,async db=>{await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");return operation(db);});}
async function restorePermission(){if(!permissionRemoved)return;await exactMutation(async db=>{
 assert.equal((await db.query('SELECT id FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2',[permissionRow.role_id,permissionRow.permission_id])).rowCount,0,'Do not overwrite a concurrent grant');
 await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)',[permissionRow.id,permissionRow.role_id,permissionRow.permission_id]);});permissionRemoved=false;}
async function restoreGrant(){if(!grantMarked)return;await exactMutation(async db=>{assert.equal((await db.query('UPDATE admin_workspace_grant SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp RETURNING id',[grantRow.id,stamp])).rowCount,1,'Only restore this test marker');});grantMarked=false;}
async function restoreMember(){if(!memberMarked)return;await exactMutation(async db=>{assert.equal((await db.query('UPDATE client_workspace_membership SET disabled_at=NULL WHERE workspace_id=$1 AND member_id=$2 AND disabled_at=$3::timestamp RETURNING id',[h.fixture.enterprises[0].workspaceId,h.actor(2).id,stamp])).rowCount,1,'Only restore this test marker');});memberMarked=false;}
async function sqlMembers(enterprise){return (await h.sql(`SELECT u.id AS "memberId",u.nickname AS "displayName",u.status AS "accountStatus"
 FROM ai_itrade_enterprise e JOIN client_workspace w ON w.id=e.workspace_id JOIN client_workspace_membership m ON m.workspace_id=w.id JOIN member_user u ON u.id=m.member_id
 WHERE e.project_id=$1 AND e.id=$2 AND e.workspace_id=$3 AND e.status='active' AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL AND w.personal_owner_member_id IS NULL
 AND m.status='active' AND m.disabled_at IS NULL AND m.removed_at IS NULL AND m.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY m.joined_at,u.id`,[h.projectId,enterprise.id,enterprise.workspaceId])).rows;}
try{
 await h.anonymous('b15_ready','/ready',200);
 if(!resume){
 stage='actual_sysuser_directory_and_count';
 const d0=validate.pageResult((await h.admin('b15_admin0_directory',p+'/directory?page=1&pageSize=20',200)).data,1,validate.enterpriseItem);
 const d1=validate.pageResult((await admin1('b15_admin1_directory',p+'/directory?page=1&pageSize=20',200)).data,1,validate.enterpriseItem);
 assert.deepEqual(d0.items.map(e=>e.id),[h.fixture.enterprises[0].id]);assert.deepEqual(d1.items.map(e=>e.id),[h.fixture.enterprises[1].id]);
 for(const[index,directory]of [[0,d0],[1,d1]]){
  const send=index===0?h.admin:admin1,e=h.fixture.enterprises[index],detail=validate.enterpriseItem((await send('b15_detail_'+index,p+'/enterprises/'+e.id,200)).data);
  assert.equal(detail.projectId,h.projectId);assert.equal(detail.workspaceId,e.workspaceId);assert.equal(detail.canExport,false);
  const list=validate.pageResult((await send('b15_members_'+index,p+'/enterprises/'+e.id+'/members?page=1&pageSize=20',200)).data,1,validate.memberItem),sql=await sqlMembers(e);
  assert.equal(list.total,sql.length);assert.equal(detail.currentMemberCount,sql.length);assert.equal(directory.items[0].currentMemberCount,sql.length);
  assert.deepEqual(list.items.map(m=>({memberId:m.memberId,displayName:m.displayName,accountStatus:m.accountStatus})),sql.slice(0,20));
  for(const m of list.items){assert.equal(m.accountCode,m.memberId);assert.equal(m.synthetic,null);assert.ok(!Object.keys(m).some(k=>/email|mobile|password|token|username/i.test(k)));}
  const next=validate.pageResult((await send('b15_members_page2_'+index,p+'/enterprises/'+e.id+'/members?page=2&pageSize=20',200)).data,2,validate.memberItem);
  assert.equal(next.total,sql.length);assert.deepEqual(next.items.map(m=>m.memberId),sql.slice(20,40).map(m=>m.memberId));
 }
 pass('real_sysuser_explicit_grants_actual_dto_to_frontend_validator_sql_counts_pagination_and_privacy');
 stage='anonymous_cross_identity_enterprise_and_input_denials';
 await h.anonymous('b15_anonymous',p+'/directory',401);await h.login(0);await h.client(0,'b15_client_not_sysuser',p+'/directory',401);
 await h.admin('b15_admin0_cross_enterprise',p+'/enterprises/'+h.fixture.enterprises[1].id,404);
 await admin1('b15_admin1_cross_enterprise',p+'/enterprises/'+h.fixture.enterprises[0].id+'/members',404);
 await h.admin('b15_forged_enterprise',p+'/enterprises/11111111-1111-4111-8111-111111111111',404);
 await h.admin('b15_invalid_page_size',p+'/directory?pageSize=10',400);
 await h.admin('b15_untrusted_workspace_input',p+'/directory?workspaceId=other',400);
 pass('protected_401_client_token_rejection_cross_enterprise_404_and_untrusted_input_400');
 stage='current_permission_and_grant_revalidation';
 permissionRow=(await h.sql('SELECT r.id,r.role_id,r.permission_id FROM sys_role_permission r JOIN sys_permission p ON p.id=r.permission_id WHERE r.role_id=$1 AND p.permission_code=$2',[second.roleId,code])).rows[0];assert.ok(permissionRow);
 await exactMutation(async db=>{assert.equal((await db.query('DELETE FROM sys_role_permission WHERE id=$1 AND role_id=$2 AND permission_id=$3 RETURNING id',[permissionRow.id,second.roleId,permissionRow.permission_id])).rowCount,1);});permissionRemoved=true;
 await admin1('b15_view_permission_revoked',p+'/directory',403);await restorePermission();
 grantRow=(await h.sql('SELECT id,deleted_at FROM admin_workspace_grant WHERE sys_user_id=$1 AND project_id=$2 AND workspace_id=$3 AND status=$4 AND deleted_at IS NULL',[second.id,h.projectId,h.fixture.enterprises[1].workspaceId,'active'])).rows[0];assert.ok(grantRow);
 await exactMutation(async db=>{assert.equal((await db.query('UPDATE admin_workspace_grant SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL RETURNING id',[grantRow.id,stamp])).rowCount,1);});grantMarked=true;
 const noGrant=validate.pageResult((await admin1('b15_grant_removed_directory',p+'/directory',200)).data,1,validate.enterpriseItem);assert.equal(noGrant.total,0);assert.equal(noGrant.items.length,0);
 await admin1('b15_grant_removed_detail',p+'/enterprises/'+h.fixture.enterprises[1].id,404);await restoreGrant();
 await admin1('b15_grant_restored_same_session',p+'/enterprises/'+h.fixture.enterprises[1].id,200);
 pass('original_current_rbac_and_workspace_grant_rechecked_without_restoring_any_historical_revocation');
 stage='member_and_account_status_are_distinct';
 const e=h.fixture.enterprises[0],before=await sqlMembers(e);assert.ok(before.some(m=>m.memberId===h.actor(2).id&&m.accountStatus==='active'));
 await exactMutation(async db=>{assert.equal((await db.query('UPDATE client_workspace_membership SET disabled_at=$3::timestamp WHERE workspace_id=$1 AND member_id=$2 AND status=$4 AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL RETURNING id',[e.workspaceId,h.actor(2).id,stamp,'active'])).rowCount,1);});memberMarked=true;
 const excluded=validate.pageResult((await h.admin('b15_member_disabled',p+'/enterprises/'+e.id+'/members',200)).data,1,validate.memberItem);
 assert.equal(excluded.total,before.length-1);assert.ok(!excluded.items.some(m=>m.memberId===h.actor(2).id));await restoreMember();
 await h.setActorStatus(2,'disabled','b15_original_account_disable');accountStopped=true;
 const disabled=validate.pageResult((await h.admin('b15_account_disabled_still_associated',p+'/enterprises/'+e.id+'/members',200)).data,1,validate.memberItem);
 assert.equal(disabled.total,before.length);assert.ok(disabled.items.some(m=>m.memberId===h.actor(2).id&&m.accountStatus==='disabled'&&m.membershipStatus==='active'));
 await h.setActorStatus(2,'active','b15_original_account_reenable');accountStopped=false;
 pass('removed_member_excluded_disabled_account_keeps_current_association_and_original_account_owner_used');
 }
 stage='original_audit_transaction_failure';
 const cid=h.invocation+'_b15_audit_failure';fault=temporaryAuditFault(withTestDatabase,[cid],cleanup,{module:'ai-itrade-admin'});await fault.install();
 await h.admin('b15_audit_failure',p+'/directory',503);await fault.remove();fault=null;
 assert.equal((await h.sql("SELECT id FROM audit_log WHERE request_summary->>'correlationId'=$1 AND status='success'",[cid])).rowCount,0);
 assert.equal((await h.sql("SELECT id FROM audit_log WHERE request_summary->>'correlationId'=$1 AND status='failed'",[cid])).rowCount,1);
 pass('original_success_audit_failure_rolls_back_and_safe_rejection_audit_is_correlated');
 stage='logout_relogin_and_persistent_read';
 await admin1('b15_logout','/auth/logout',200,{method:'POST'});await admin1('b15_old_session_rejected',p+'/directory',401);
 token1=null;const restored=validate.pageResult((await admin1('b15_relogin_read',p+'/directory',200)).data,1,validate.enterpriseItem);assert.deepEqual(restored.items.map(e=>e.id),[h.fixture.enterprises[1].id]);
 for(const request of h.requests.filter(r=>r.path.startsWith(p)&&[200,503].includes(r.status))){
  const audits=await h.sql("SELECT status FROM audit_log WHERE module='ai-itrade-admin' AND action LIKE 'enterprise-ledger.%' AND request_summary->>'correlationId'=$1",[request.correlationId]);
  assert.deepEqual(audits.rows.map(a=>a.status),[request.status===200?'success':'failed']);
 }
 pass('real_relogin_readback_old_session_denial_and_original_correlated_audit');
 const runtime=JSON.parse(readFileSync(resolve(h.root,'.artifacts/itrade-test/runtime.json'),'utf8'));
 const requests=[...(previous?.requests.filter(r=>r.pass)??[]),...h.requests];
 writeFileSync(resolve(h.root,'.artifacts/itrade-test/B15-B-http.json'),JSON.stringify({status:'PASS',stage,sourceSha:runtime.sourceSha,checks,requests,cleanup,previousFailedAttempt:resume?'B15-B-http-failure.json':null,export:'NOT_OPEN_NO_TRUSTED_CONTRACT',modelRequests:0,nonempty_second_page_fixture:'Targeted 21-row contract test; actual HTTP current-scope pagination SQL-matched without creating extra technical accounts'},null,2));
 console.log(JSON.stringify({status:'PASS',checks:checks.length,requests:h.requests.length,sourceSha:runtime.sourceSha}));
}catch(error){writeFileSync(resolve(h.root,'.artifacts/itrade-test/B15-B-http-failure.json'),JSON.stringify({status:'FAIL',stage,reason:error.message,checks,requests:h.requests,cleanup},null,2));console.error(JSON.stringify({status:'FAIL',stage,reason:error.message}));process.exitCode=1;}
finally{
 try{await fault?.remove();await restoreMember();await restoreGrant();await restorePermission();if(accountStopped)await h.setActorStatus(2,'active','b15_cleanup_account_reenable');}
 catch(error){console.error(JSON.stringify({status:'CLEANUP_FAILED',reason:error.message}));process.exitCode=1;}
 writeFileSync(resolve(h.root,'.artifacts/itrade-test/B15-B-http-cleanup.json'),JSON.stringify({status:process.exitCode?'SEE_ATTEMPT_RESULT':'PASS',cleanup,grantMarked,permissionRemoved,memberMarked,accountStopped},null,2));
}
