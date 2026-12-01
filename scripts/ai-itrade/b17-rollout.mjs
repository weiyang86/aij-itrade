// Open only API-verified isolated-test routes; menu visibility grants no API or enterprise authority.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv, isDeepStrictEqual } from 'node:util';
import { withTestDatabase } from './test-database.mjs';
import { root, paths, loadTestState } from './test-config.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
for (const name of ['B17-pdf-http.json', 'B17-pdf-recognition-http.json', 'B17-admin-http.json'])
  assert.equal(JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test', name), 'utf8')).status, 'PASS');
const { values } = loadTestState();
const result = await withTestDatabase(async (db, identity, _v, owner) => {
  const roleId = stableId(owner.instanceId, 'b17-admin-campaign-lead-role'), changes = [];
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
    assert.equal((await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1', [roleId])).rowCount, 1);
    for (const [kind, route, title] of [['campaign', 'campaigns', 'AI-iTrade 活动台账'], ['lead', 'leads', 'AI-iTrade 脱敏线索台账']]) {
      const path = '/admin/plugins/ai-itrade/records/' + route, code = 'plugin.ai-itrade.' + kind + '-ledger.view';
      const id = stableId(owner.instanceId, 'b17-menu-' + route);
      assert.equal((await db.query("SELECT rp.id FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.permission_code=$2 AND p.status='active'", [roleId, code])).rowCount, 1);
      const old = (await db.query('SELECT * FROM sys_menu WHERE id=$1 OR path=$2', [id, path])).rows; assert.ok(old.length <= 1);
      if (old.length) {
        for (const [key, expected] of Object.entries({ id, path, permission_code: code, plugin_code: 'ai-itrade', status: 'active', visible: true, deleted_at: null })) assert.equal(old[0][key], expected);
        assert.equal((await db.query('SELECT id FROM sys_role_menu WHERE role_id=$1 AND menu_id=$2', [roleId, id])).rowCount, 1, 'Never restore revoked menu links');
      } else {
        await db.query("INSERT INTO sys_menu(id,title,path,type,permission_code,plugin_code,sort_order,visible,status,created_at,updated_at) VALUES($1,$2,$3,'menu',$4,'ai-itrade',$5,true,'active',now(),now())", [id, title, path, code, kind === 'campaign' ? 88 : 89]);
        await db.query('INSERT INTO sys_role_menu(id,role_id,menu_id) VALUES($1,$2,$3)', [stableId(owner.instanceId, 'b17-role-menu-' + route), roleId, id]); changes.push('new-feature-menu:' + route);
      }
    }
    if (changes.length) await db.query("INSERT INTO audit_log(id,module,action,status,resource_type,resource_id,request_summary,created_at) VALUES($1,'ai-itrade-admin','test.b17.menu.register','success','role',$2,$3::jsonb,now())", [randomUUID(), roleId, JSON.stringify({ correlationId: 'b17-rollout-' + randomUUID(), changes })]);
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; }
  const flag = 'AI_ITRADE_TRADE_PDF_ENABLED', before = readFileSync(paths.env, 'utf8'); assert.ok(isDeepStrictEqual(parseEnv(before), values));
  const after = before.split(/\r?\n/).filter(l => !new RegExp('^\\s*(?:export\\s+)?' + flag + '\\s*=').test(l)).join('\n').trimEnd() + '\n' + flag + '=true\n';
  const omit = v => Object.fromEntries(Object.entries(v).filter(([k]) => k !== flag)); assert.ok(isDeepStrictEqual(omit(values), omit(parseEnv(after))));
  if (values[flag] !== 'true') writeFileSync(paths.env, after, { mode: 0o600 }); loadTestState();
  return { status: 'PASS', identity, changes, flag, unrelatedIsolationConfigPreserved: true, enterpriseGrantsModified: 0 };
});
console.log(JSON.stringify(result));
