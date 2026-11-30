// Open only the isolated-test, actually HTTP-verified entries. No authority is
// created by navigation. Only the two NEW B16 synthetic maintenance roles receive a menu.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv, isDeepStrictEqual } from 'node:util';
import { withTestDatabase } from './test-database.mjs';
import { root, directory, paths, loadTestState } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const first = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B16-D-live-core.json'), 'utf8'));
const admin = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B16-D-admin-core.json'), 'utf8'));
for (const id of ['client-marketing', 'client-knowledge']) assert.ok(first.checks.some(c => c.id === id && c.status === 'PASS' && c.evidence === 'LIVE_HTTP'));
assert.ok(admin.checks.some(c => c.id === 'admin-core' && c.status === 'PASS' && c.evidence === 'LIVE_HTTP'));
const { values } = loadTestState(), actors = JSON.parse(readFileSync(resolve(directory, 'B16-actors.json'), 'utf8'));
const flag = 'AI_ITRADE_BUSINESS_REVIEWS_ENABLED', path = '/admin/plugins/ai-itrade/admin-access-review';
const result = await withTestDatabase(async (db, identity, _values, owner) => {
  assert.equal(actors.instanceId, owner.instanceId); assert.equal(actors.repository, root);
  const menuId = stableId(owner.instanceId, 'b16-menu-admin-access-review'), code = 'plugin.ai-itrade.admin-access.view';
  const changes = []; await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    assert.equal((await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL", [actors.projectId])).rowCount, 1);
    const ps = (await db.query('SELECT id,status FROM sys_permission WHERE permission_code=$1', [code])).rows;
    assert.equal(ps.length, 1); assert.equal(ps[0].status, 'active');
    const menus = (await db.query('SELECT * FROM sys_menu WHERE id=$1 OR path=$2', [menuId, path])).rows; assert.ok(menus.length <= 1);
    if (menus.length) {
      for (const [k, v] of Object.entries({ id: menuId, path, permission_code: code, plugin_code: 'ai-itrade', visible: true, status: 'active', deleted_at: null })) assert.equal(menus[0][k], v);
    } else {
      await db.query("INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at) VALUES($1,'AI-iTrade 企业访问授权复核',$2,'menu',$3,'ai-itrade',87,true,'active',now(),now())", [menuId, path, code]);
      changes.push('new-exact-review-menu');
    }
    for (const kind of ['requester', 'reviewer']) {
      const actor = actors.admins[kind];
      const members = (await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1', [actor.roleId])).rows;
      assert.deepEqual(members.map(v => v.user_id), [actor.id]);
      assert.equal((await db.query('SELECT id FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2', [actor.roleId, ps[0].id])).rowCount, 1);
      const links = (await db.query('SELECT id FROM sys_role_menu WHERE role_id=$1 AND menu_id=$2', [actor.roleId, menuId])).rows;
      if (menus.length) assert.equal(links.length, 1, 'Never restore an existing revoked menu link');
      else {
        assert.equal(links.length, 0); await db.query('INSERT INTO sys_role_menu(id,role_id,menu_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b16-menu-role-' + kind), actor.roleId, menuId]); changes.push('explicit-new-menu:' + kind);
      }
    }
    if (changes.length) await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b16.menu.register','success','menu',$2,$3::jsonb,now())", [randomUUID(), menuId, JSON.stringify({ correlationId: 'b16-menu-' + randomUUID(), projectId: actors.projectId, changes })]);
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; }
  const before = readFileSync(paths.env, 'utf8'); assert.ok(isDeepStrictEqual(parseEnv(before), values));
  const after = before.split(/\r?\n/).filter(line => !new RegExp('^\\s*(?:export\\s+)?' + flag + '\\s*=').test(line)).join('\n').trimEnd() + '\n' + flag + '=true\n';
  const omit = v => Object.fromEntries(Object.entries(v).filter(([k]) => k !== flag));
  assert.ok(isDeepStrictEqual(omit(values), omit(parseEnv(after))));
  if (values[flag] !== 'true') writeFileSync(paths.env, after, { mode: 0o600 });
  loadTestState(); return { status: 'PASS', identity, changes, flag, restartRequired: values[flag] !== 'true', unrelatedConfigPreserved: true };
});
console.log(JSON.stringify(result));
