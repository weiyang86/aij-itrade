// New minimal feature authority only for the explicitly selected synthetic SysUser.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const actors = JSON.parse(readFileSync(resolve(directory, 'B16-actors.json'), 'utf8'));
const result = await withTestDatabase(async (db, identity, _values, owner) => {
  assert.equal(actors.instanceId, owner.instanceId); assert.equal(actors.repository, root);
  const userId = actors.admins.nativeTarget.id, roleId = stableId(owner.instanceId, 'b18-business-audit-reader');
  const codes = ['admin.log.read', 'plugin.ai-itrade.business-audit.view'], changes = [];
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    const user = (await db.query('SELECT is_super_admin,status,deleted_at FROM sys_user WHERE id=$1', [userId])).rows[0];
    assert.ok(user && !user.is_super_admin && user.status === 'active' && user.deleted_at === null);
    const grants = (await db.query("SELECT workspace_id,mode,status,deleted_at FROM admin_workspace_grant WHERE namespace='ai-itrade:test' AND project_id=$1 AND sys_user_id=$2", [actors.projectId, userId])).rows;
    assert.ok(grants.some(g => g.workspace_id === actors.enterprises.a.workspaceId && g.mode === 'read' && g.status === 'active' && g.deleted_at === null));
    let role = (await db.query('SELECT * FROM sys_role WHERE id=$1 OR role_code=$2', [roleId, 'itrade-b18-business-audit-reader'])).rows;
    assert.ok(role.length <= 1); const existed = role.length === 1;
    if (!existed) {
      await db.query("INSERT INTO sys_role(id,role_code,role_name,data_scope,status,created_at,updated_at) VALUES($1,'itrade-b18-business-audit-reader','B18 合成企业业务审计只读','all','active',now(),now())", [roleId]);
      await db.query('INSERT INTO sys_user_role(id,user_id,role_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b18-audit-user-role'), userId, roleId]); changes.push('new-selected-feature-role');
    } else { assert.equal(role[0].id, roleId); assert.equal(role[0].status, 'active'); assert.equal(role[0].deleted_at, null); }
    assert.deepEqual((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1', [roleId])).rows.map(r => r.user_id), [userId]);
    for (const code of codes) {
      let permissions = (await db.query('SELECT id,status FROM sys_permission WHERE permission_code=$1', [code])).rows;
      assert.ok(permissions.length <= 1);
      if (code === 'admin.log.read') assert.equal(permissions.length, 1, 'Original core audit permission must exist');
      if (!permissions.length) {
        const id = stableId(owner.instanceId, 'b18-permission-' + code);
        await db.query("INSERT INTO sys_permission(id,permission_code,permission_name,resource_type,module,action,status,created_at,updated_at) VALUES($1,$2,'AI-iTrade 企业业务审计查看','api','ai-itrade','view','active',now(),now())", [id, code]);
        permissions = [{ id, status: 'active' }]; changes.push('new-feature-permission');
      }
      assert.equal(permissions[0].status, 'active');
      const links = (await db.query('SELECT id FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2', [roleId, permissions[0].id])).rows;
      if (existed) assert.equal(links.length, 1, 'Never restore a revoked feature link');
      else {
        assert.equal(links.length, 0);
        await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b18-audit-link-' + code), roleId, permissions[0].id]);
      }
    }
    assert.deepEqual((await db.query('SELECT p.permission_code FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 ORDER BY p.permission_code', [roleId])).rows.map(r => r.permission_code), codes);
    if (changes.length) await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b18.audit-fixtures.register','success','role',$2,$3::jsonb,now())",
      [randomUUID(), roleId, JSON.stringify({ correlationId: 'b18-fixtures-' + randomUUID(), projectId: actors.projectId, userId, changes })]);
    await db.query('COMMIT');
    return { status: 'PASS', identity, userId, roleId, permissions: codes, changes, domainPermissionsAdded: 0,
      enterpriseGrantsModified: 0, historicalAuthoritiesRestored: false };
  } catch (error) { await db.query('ROLLBACK'); throw error; }
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B18-admin-fixtures.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
