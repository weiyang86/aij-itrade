// Initial, exact feature authority for the selected synthetic SysUser; never writes an enterprise grant.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const actors = JSON.parse(readFileSync(resolve(directory, 'B16-actors.json'), 'utf8'));
const result = await withTestDatabase(async (db, identity, _values, owner) => {
  assert.equal(actors.instanceId, owner.instanceId); assert.equal(actors.repository, root);
  const userId = actors.admins.nativeTarget.id, roleId = stableId(owner.instanceId, 'b17-admin-campaign-lead-role');
  const codes = ['campaign', 'lead'].map(k => 'plugin.ai-itrade.' + k + '-ledger.view'), changes = [];
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    const user = (await db.query('SELECT id,is_super_admin,status,deleted_at FROM sys_user WHERE id=$1', [userId])).rows[0];
    assert.ok(user && !user.is_super_admin && user.status === 'active' && user.deleted_at === null);
    const grant = (await db.query("SELECT mode,status,deleted_at FROM admin_workspace_grant WHERE namespace='ai-itrade:test' AND project_id=$1 AND sys_user_id=$2 AND workspace_id=$3",
      [actors.projectId, userId, actors.enterprises.a.workspaceId])).rows;
    assert.equal(grant.length, 1); assert.equal(grant[0].status, 'active'); assert.equal(grant[0].mode, 'read'); assert.equal(grant[0].deleted_at, null);
    let role = (await db.query('SELECT * FROM sys_role WHERE id=$1 OR role_code=$2', [roleId, 'itrade-b17-campaign-lead-reader'])).rows;
    const existed = role.length > 0; assert.ok(role.length <= 1);
    if (!existed) {
      await db.query("INSERT INTO sys_role(id,role_code,role_name,data_scope,status,created_at,updated_at) VALUES($1,'itrade-b17-campaign-lead-reader','B17 合成活动线索只读','all','active',now(),now())", [roleId]);
      changes.push('new-minimal-feature-role');
      await db.query('INSERT INTO sys_user_role(id,user_id,role_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b17-admin-user-role'), userId, roleId]);
    } else { assert.equal(role[0].id, roleId); assert.equal(role[0].status, 'active'); assert.equal(role[0].deleted_at, null); }
    assert.deepEqual((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1', [roleId])).rows.map(r => r.user_id), [userId]);
    for (const code of codes) {
      let ps = (await db.query('SELECT id,status FROM sys_permission WHERE permission_code=$1', [code])).rows; assert.ok(ps.length <= 1);
      if (!ps.length) {
        const id = stableId(owner.instanceId, 'b17-permission-' + code);
        await db.query("INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,status,created_at,updated_at) VALUES($1,$2,$3,'api','ai-itrade','view','active',now(),now())", [id, code, 'B17 ' + code]);
        ps = [{ id, status: 'active' }]; changes.push('new-permission:' + code);
      }
      assert.equal(ps[0].status, 'active', 'Never restore stopped authority');
      const links = (await db.query('SELECT id FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2', [roleId, ps[0].id])).rows;
      if (existed) assert.equal(links.length, 1, 'Never restore revoked feature links');
      else { assert.equal(links.length, 0); await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b17-link-' + code), roleId, ps[0].id]); }
    }
    assert.deepEqual((await db.query('SELECT p.permission_code FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1', [roleId])).rows.map(r => r.permission_code).sort(), codes.sort());
    if (changes.length) await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b17.fixtures.register','success','role',$2,$3::jsonb,now())",
      [randomUUID(), roleId, JSON.stringify({ correlationId: 'b17-fixtures-' + randomUUID(), projectId: actors.projectId, userId, changes })]);
    await db.query('COMMIT'); return { status: 'PASS', identity, userId, roleId, permissions: codes, changes, enterpriseGrantsModified: 0, historicalAuthoritiesRestored: false };
  } catch (error) { await db.query('ROLLBACK'); throw error; }
});
console.log(JSON.stringify(result));
