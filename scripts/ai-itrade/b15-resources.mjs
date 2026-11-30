// Root-only, exact B15 synthetic Admin metadata. Never repairs a stopped permission/menu or missing historical grant.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {withTestDatabase} from './test-database.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
import {stableId} from './enterprise-fixtures/fixtures.mjs';
const action=process.argv[2];assert.ok(['plan','apply','menus-plan','menus-apply'].includes(action));
const apply=action.endsWith('apply'),menus=action.startsWith('menus-');
const code='plugin.ai-itrade.enterprise-ledger.view',path='/admin/plugins/ai-itrade/enterprise-ledger';
const result=await withTestDatabase(async(db,identity,_values,owner)=>{
 const base=readSyntheticCredentials();assert.equal(base.instanceId,owner.instanceId);
 const actor=base.admins[1],permissionId=stableId(base.instanceId,'b15-permission-'+code),menuId=stableId(base.instanceId,'b15-menu-enterprise-ledger');
 const changes=[];await db.query('BEGIN');
 try{
  if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");else await db.query('SET TRANSACTION READ ONLY');
  assert.equal((await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL",[base.projectId])).rowCount,1);
  const users=(await db.query("SELECT u.id FROM sys_user u JOIN sys_user_role g ON g.user_id=u.id JOIN sys_role r ON r.id=g.role_id WHERE g.role_id=$1 AND u.status='active' AND u.deleted_at IS NULL AND r.status='active' AND r.deleted_at IS NULL ORDER BY u.id",[actor.roleId])).rows;
  assert.deepEqual(users.map(x=>x.id),[actor.id],'Only the explicit isolated synthetic administrator role');
  assert.equal((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1',[actor.roleId])).rowCount,1,'No other identity shares this role');
  const ps=(await db.query('SELECT * FROM sys_permission WHERE permission_code=$1 OR id=$2',[code,permissionId])).rows;assert.ok(ps.length<=1);
  const p=ps[0];
  const definition={permission_code:code,permission_name:'AI-iTrade 企业与关联账号台账查看',resource_type:'api',module:'enterprise-ledger',action:'view',api_path:'/api/admin/plugins/ai-itrade/enterprise-ledger',status:'active'};
  if(p){assert.equal(p.id,permissionId);for(const[k,v]of Object.entries(definition))assert.equal(p[k],v,'Permission conflict; never restore');}
  const grants=(await db.query('SELECT id,role_id,permission_id FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2',[actor.roleId,permissionId])).rows;
  if(p)assert.equal(grants.length,1,'Existing permission lacks the expected grant: do not restore a historical revocation');
  if(!p){
   assert.equal(grants.length,0);assert.equal(menus,false,'Register permission before opening menu');
   changes.push({type:'permission',code},{type:'explicit-synthetic-role-permission',actorSysUserId:actor.id,code});
   if(apply){await db.query("INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,api_path,status,created_at,updated_at) VALUES($1,$2,$3,'api','enterprise-ledger','view',$4,'active',now(),now())",[permissionId,code,definition.permission_name,definition.api_path]);
    await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)',[stableId(base.instanceId,'b15-role-permission-'+code),actor.roleId,permissionId]);}
  }
  if(menus){
   assert.ok(p);
   const rows=(await db.query('SELECT * FROM sys_menu WHERE path=$1 OR id=$2',[path,menuId])).rows;assert.ok(rows.length<=1);
   const m=rows[0],links=(await db.query('SELECT id FROM sys_role_menu WHERE role_id=$1 AND menu_id=$2',[actor.roleId,menuId])).rows;
   if(m){for(const[k,v]of Object.entries({id:menuId,path,title:'AI-iTrade 企业与关联账号台账',permission_code:code,plugin_code:'ai-itrade',type:'menu',parent_id:null,visible:true,status:'active',deleted_at:null}))assert.equal(m[k],v,'Do not restore/replace menu');assert.equal(links.length,1,'Do not restore revoked menu grant');}
   else{assert.equal(links.length,0);changes.push({type:'authorized-menu',path},{type:'explicit-synthetic-role-menu',actorSysUserId:actor.id});if(apply){await db.query("INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at) VALUES($1,'AI-iTrade 企业与关联账号台账',$2,'menu',$3,'ai-itrade',85,true,'active',now(),now())",[menuId,path,code]);await db.query('INSERT INTO sys_role_menu(id,role_id,menu_id) VALUES($1,$2,$3)',[stableId(base.instanceId,'b15-role-menu-enterprise-ledger'),actor.roleId,menuId]);}}
  }
  if(apply&&changes.length)await db.query("INSERT INTO audit_log(id,module,action,status,method,path,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b15.resources.register','success','POST','local/ai-itrade/test/b15-resources','synthetic-admin-resources',$2,$3::jsonb,now())",[randomUUID(),permissionId,JSON.stringify({correlationId:'b15-resources-'+randomUUID(),runId:'run_ea85fb033593',taskId:'task_10e262b70b98',changes})]);
  await db.query(apply?'COMMIT':'ROLLBACK');return{status:apply?'APPLIED':'PLAN',identity,changes,explicitActorSysUserId:actor.id,workspaceGrantsChanged:0,otherIdentitiesGranted:0,revokedRowsRestored:false};
 }catch(e){await db.query('ROLLBACK');throw e;}
});
console.log(JSON.stringify(result));
