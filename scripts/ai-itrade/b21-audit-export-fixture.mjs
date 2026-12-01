// Original target-protected metadata registration; one designated synthetic SysUser, one new feature only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const actors=JSON.parse(readFileSync(resolve(directory,'B16-actors.json'),'utf8'));
const result=await withTestDatabase(async(db,identity,_values,owner)=>{
  assert.equal(actors.instanceId,owner.instanceId);assert.equal(actors.repository,root);
  const userId=actors.admins.nativeTarget.id, code='plugin.ai-itrade.business-audit.export';
  const roleId=stableId(owner.instanceId,'b21-audit-export-role'), permissionId=stableId(owner.instanceId,'b21-audit-export-permission');
  const userLink=stableId(owner.instanceId,'b21-audit-export-user'), permissionLink=stableId(owner.instanceId,'b21-audit-export-link');
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    const user=(await db.query('SELECT status,is_super_admin,deleted_at FROM sys_user WHERE id=$1',[userId])).rows[0];
    assert.ok(user&&user.status==='active'&&!user.is_super_admin&&user.deleted_at===null);
    assert.equal((await db.query("SELECT id FROM admin_workspace_grant WHERE sys_user_id=$1 AND workspace_id=$2 AND namespace='ai-itrade:test' AND project_id=$3 AND mode='read' AND status='active' AND deleted_at IS NULL",[userId,actors.enterprises.a.workspaceId,actors.projectId])).rowCount,1);
    const roles=(await db.query('SELECT id,status,deleted_at FROM sys_role WHERE id=$1 OR role_code=$2',[roleId,'itrade-b21-audit-export'])).rows;
    assert.ok(roles.length<=1);const changes=[];
    if(!roles.length){
      assert.equal((await db.query('SELECT id FROM sys_permission WHERE permission_code=$1',[code])).rowCount,0,'New feature must not overwrite authority');
      await db.query("INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,status,created_at,updated_at) VALUES($1,$2,'AI-iTrade 企业业务审计脱敏导出','api','ai-itrade','export','active',now(),now())",[permissionId,code]);
      await db.query("INSERT INTO sys_role(id,role_code,role_name,data_scope,status,created_at,updated_at) VALUES($1,'itrade-b21-audit-export','B21 指定合成审计导出','all','active',now(),now())",[roleId]);
      await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)',[permissionLink,roleId,permissionId]);
      await db.query('INSERT INTO sys_user_role(id,user_id,role_id) VALUES($1,$2,$3)',[userLink,userId,roleId]);
      changes.push('one-new-feature-permission','one-designated-synthetic-user-role');
      await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b21.export.register','success','role',$2,$3::jsonb,now())",[randomUUID(),roleId,JSON.stringify({correlationId:'b21-fixture-'+randomUUID(),projectId:actors.projectId,userId,changes})]);
    } else {assert.equal(roles[0].id,roleId);assert.equal(roles[0].status,'active');assert.equal(roles[0].deleted_at,null);}
    assert.deepEqual((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1',[roleId])).rows.map(r=>r.user_id),[userId]);
    assert.deepEqual((await db.query("SELECT p.permission_code FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.status='active'",[roleId])).rows.map(r=>r.permission_code),[code],'Missing/changed links are never restored');
    await db.query('COMMIT');return {status:'PASS',identity,userId,roleId,changes,enterpriseGrantsModified:0,historicalAuthoritiesRestored:false};
  } catch(e){await db.query('ROLLBACK');throw e;}
});
writeFileSync(resolve(root,'.artifacts/itrade-test/B21-audit-export-fixture.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result));
