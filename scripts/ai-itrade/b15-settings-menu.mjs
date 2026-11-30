// Root-only isolated synthetic menu registration. Existing permission/identity owners remain authoritative.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {withTestDatabase} from './test-database.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
import {stableId} from './enterprise-fixtures/fixtures.mjs';
const [action]=process.argv.slice(2);assert.ok(['plan','apply'].includes(action));assert.equal(process.argv.length,3);
assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B15-C-http.json','utf8')).status,'PASS');
const apply=action==='apply',path='/admin/plugins/ai-itrade/plugin-settings',code='admin.config.manage';
console.log(JSON.stringify(await withTestDatabase(async(db,identity,_values,owner)=>{
 const base=readSyntheticCredentials();assert.equal(base.instanceId,owner.instanceId);
 const actor=base.admins[0],menuId=stableId(base.instanceId,'b15-menu-plugin-settings'),changes=[];
 await db.query('BEGIN');
 try{
  if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");else await db.query('SET TRANSACTION READ ONLY');
  assert.equal((await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL",[base.projectId])).rowCount,1);
  const users=(await db.query("SELECT u.id FROM sys_user u JOIN sys_user_role g ON g.user_id=u.id JOIN sys_role r ON r.id=g.role_id WHERE g.role_id=$1 AND u.status='active' AND u.deleted_at IS NULL AND r.status='active' AND r.deleted_at IS NULL ORDER BY u.id",[actor.roleId])).rows;
  assert.deepEqual(users.map(x=>x.id),[actor.id]);assert.equal((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1',[actor.roleId])).rowCount,1);
  assert.equal((await db.query("SELECT id FROM sys_permission WHERE permission_code=$1 AND status='active'",[code])).rowCount,1,'Never create/restore permission');
  const rows=(await db.query('SELECT * FROM sys_menu WHERE path=$1 OR id=$2',[path,menuId])).rows;assert.ok(rows.length<=1);
  const m=rows[0],links=(await db.query('SELECT id FROM sys_role_menu WHERE role_id=$1 AND menu_id=$2',[actor.roleId,menuId])).rows;
  if(m){for(const[k,v]of Object.entries({id:menuId,path,title:'AI-iTrade 插件配置',permission_code:code,plugin_code:'ai-itrade',type:'menu',parent_id:null,visible:true,status:'active',deleted_at:null}))assert.equal(m[k],v,'Never repair historical metadata');assert.equal(links.length,1,'Never restore revoked menu');}
  else{assert.equal(links.length,0);changes.push({type:'authorized-menu',path},{type:'explicit-synthetic-role-menu',actorSysUserId:actor.id});if(apply){await db.query("INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at) VALUES($1,'AI-iTrade 插件配置',$2,'menu',$3,'ai-itrade',86,true,'active',now(),now())",[menuId,path,code]);await db.query('INSERT INTO sys_role_menu(id,role_id,menu_id) VALUES($1,$2,$3)',[stableId(base.instanceId,'b15-role-menu-plugin-settings'),actor.roleId,menuId]);}}
  if(apply&&changes.length)await db.query("INSERT INTO audit_log(id,module,action,status,method,path,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b15.settings-menu.register','success','POST','local/ai-itrade/test/b15-settings-menu','synthetic-admin-menu',$2,$3::jsonb,now())",[randomUUID(),menuId,JSON.stringify({correlationId:'b15-settings-menu-'+randomUUID(),taskId:'task_10e262b70b98',changes})]);
  await db.query(apply?'COMMIT':'ROLLBACK');return{status:apply?'APPLIED':'PLAN',identity,changes,permissionsChanged:0,workspaceGrantsChanged:0,otherIdentitiesGranted:0,revokedRowsRestored:false};
 }catch(error){await db.query('ROLLBACK');throw error;}
})));
