// Navigation for the already HTTP-verified, explicitly authorized test identity.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
assert.equal(JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B18-audit-http.json'), 'utf8')).status, 'PASS');
const actors = JSON.parse(readFileSync(resolve(directory, 'B16-actors.json'), 'utf8'));
const result = await withTestDatabase(async (db, identity, _values, owner) => {
  assert.equal(actors.instanceId, owner.instanceId); assert.equal(actors.repository, root);
  const roleId = stableId(owner.instanceId, 'b18-business-audit-reader'), menuId = stableId(owner.instanceId, 'b18-menu-business-audit');
  const path = '/admin/plugins/ai-itrade/business-audit', code = 'plugin.ai-itrade.business-audit.view', changes = [];
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    assert.deepEqual((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1', [roleId])).rows.map(r => r.user_id), [actors.admins.nativeTarget.id]);
    assert.equal((await db.query("SELECT p.id FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.permission_code=$2 AND p.status='active'", [roleId, code])).rowCount, 1);
    const menus = (await db.query('SELECT * FROM sys_menu WHERE id=$1 OR path=$2', [menuId, path])).rows;
    assert.ok(menus.length <= 1);
    const links = (await db.query('SELECT id FROM sys_role_menu WHERE role_id=$1 AND menu_id=$2', [roleId, menuId])).rows;
    if (menus.length) {
      for (const [k, v] of Object.entries({ id: menuId, path, permission_code: code, plugin_code: 'ai-itrade', visible: true, status: 'active', deleted_at: null })) assert.equal(menus[0][k], v);
      assert.equal(links.length, 1, 'Never restore a revoked menu link');
    } else {
      assert.equal(links.length, 0);
      await db.query("INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at) VALUES($1,'AI-iTrade 企业业务审计',$2,'menu',$3,'ai-itrade',90,true,'active',now(),now())", [menuId, path, code]);
      await db.query('INSERT INTO sys_role_menu(id,role_id,menu_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b18-business-audit-menu-role'), roleId, menuId]);
      changes.push('new-exact-business-audit-menu', 'selected-synthetic-role-menu');
    }
    if (changes.length) await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b18.menu.register','success','menu',$2,$3::jsonb,now())", [randomUUID(), menuId, JSON.stringify({ correlationId: 'b18-menu-' + randomUUID(), projectId: actors.projectId, changes })]);
    await db.query('COMMIT'); return { status: 'PASS', identity, path, menuId, changes, permissionsAdded: 0, enterpriseGrantsModified: 0 };
  } catch (error) { await db.query('ROLLBACK'); throw error; }
});
writeFileSync(resolve(root, '.artifacts/itrade-test/B18-audit-menu.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
