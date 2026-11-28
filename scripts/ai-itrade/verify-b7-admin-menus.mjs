import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), base = readSyntheticCredentials(), checks = [], sessions = [];
const paths = ['marketing', 'trade'].map(kind => '/admin/plugins/ai-itrade/records/' + kind), run = 'b7-menu-' + randomUUID();
async function request(name, path, index, expected = 200, options = {}) {
  await withTestDatabase(async () => {}); const cid = run + '-' + checks.length;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options, headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': cid, ...(index === null ? {} : { authorization: 'Bearer ' + sessions[index] }) }, signal: AbortSignal.timeout(15000) });
  const body = await response.json(); assert.equal(response.status, expected, name); checks.push({ name, actual: response.status, expected, correlationId: cid }); return body.data;
}
const flatten = rows => rows.flatMap(x => [x, ...flatten(x.children ?? [])]);
try {
  for (let i = 0; i < 3; i++) {
    const account = base.admins[i]; sessions[i] = (await request('login-' + i, '/auth/login', null, 200, { method: 'POST', body: JSON.stringify({ username: account.username, password: account.password }) })).accessToken;
    const menus = flatten(await request('actual-authorized-menus-' + i, '/admin/menus/my', i));
    for (const path of paths) assert.equal(menus.some(x => x.path === path), i < 2);
  }
  const permission = await withTestDatabase(async db => (await db.query("SELECT id,status FROM sys_permission WHERE permission_code='plugin.ai-itrade.marketing-ledger.view'")).rows[0]); assert.equal(permission.status, 'active');
  try {
    await withTestDatabase(db => db.query("UPDATE sys_permission SET status='disabled' WHERE id=$1 AND status='active'", [permission.id]));
    const menus = flatten(await request('revoked-functional-permission-hides-only-its-menu', '/admin/menus/my', 1));
    assert.equal(menus.some(x => x.path === paths[0]), false); assert.equal(menus.some(x => x.path === paths[1]), true);
    await request('same-old-session-api-also-rejects-revoked-menu-permission', '/plugins/ai-itrade/admin/ledger/marketing/enterprises', 1, 403);
  } finally { await withTestDatabase(db => db.query("UPDATE sys_permission SET status=$2 WHERE id=$1", [permission.id, permission.status])); }
  const restored = flatten(await request('exact-original-permission-restored', '/admin/menus/my', 1));
  assert.ok(paths.every(path => restored.some(x => x.path === path)));
  const metadata = await withTestDatabase(async db => (await db.query('SELECT path,permission_code,plugin_code,status FROM sys_menu WHERE path=ANY($1::text[]) ORDER BY path', [paths])).rows);
  assert.equal(metadata.length, 2); assert.ok(metadata.every(x => x.plugin_code === 'ai-itrade' && x.status === 'active'));
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-admin-menus.json'), JSON.stringify({ status: 'PASS', checks, metadata, staticMenuFixtures: false }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, paths }));
} catch (error) {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-admin-menus.json'), JSON.stringify({ status: 'FAIL', checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', reason: error.message })); process.exitCode = 1;
}
