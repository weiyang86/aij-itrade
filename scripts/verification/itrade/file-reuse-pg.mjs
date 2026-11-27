import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { main } from '../../ai-itrade/file-reuse/main.mjs';
import { main as core } from '../../ai-itrade/core-management-resources/main.mjs';
import { assertHttpValues } from '../../ai-itrade/file-reuse/http-contract.mjs';

const results = [];
const first = await main('apply'), repeat = await main('apply');
assert.equal(first.created, 0); assert.equal(repeat.created, 0);
results.push({ id: 'installed-file-definitions-repeat-zero', pass: true });
assert.equal((await core('plan')).plan.changes, 0);
results.push({ id: 'existing-six-core-definitions-still-idempotent', pass: true });
const baseline = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B4-core-resources-before.json'), 'utf8'));
await withTestDatabase(async (db, _identity, values) => {
  assertHttpValues(values);
  const grants = (await db.query('SELECT * FROM sys_role_permission ORDER BY id')).rows;
  const roleMenus = (await db.query('SELECT * FROM sys_role_menu ORDER BY id')).rows;
  const plugin = (await db.query('SELECT * FROM sys_menu WHERE path=$1', ['/admin/plugins/ai-itrade'])).rows;
  const normalized = JSON.parse(JSON.stringify({ grants, roleMenus, plugin }));
  assert.deepEqual(normalized, { grants: baseline.grants, roleMenus: baseline.roleMenus, plugin: baseline.plugin });
  const menu = (await db.query('SELECT parent_id,permission_code,status,deleted_at FROM sys_menu WHERE id=$1 AND path=$2', ['itrade-base-files', '/auth/files'])).rows;
  assert.deepEqual(menu, [{ parent_id: null, permission_code: 'admin.file.read', status: 'active', deleted_at: null }]);
});
results.push({ id: 'original-grants-and-plugin-preserved-owned-top-level-file-menu', pass: true });
writeFileSync(resolve(root, '.artifacts/itrade-test/B4-file-pg.json'), JSON.stringify({ status: 'PASS', checks: results.length, results }, null, 2));
console.log(JSON.stringify({ status: 'PASS', checks: results.length, noAutomaticGrants: true }));
