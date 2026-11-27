import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials, grantSyntheticOperator } from '../../ai-itrade/test-seed.mjs';

const { values } = loadTestState(), accounts = readSyntheticCredentials();
const base = values.NEXT_PUBLIC_API_URL, results = [];
const adminPath = '/plugins/ai-itrade/admin/context', clientPath = '/client/plugins/ai-itrade/context';
async function request(id, path, expected, options = {}) {
  const correlationId = 'itrade-' + id + '-' + randomUUID();
  const headers = { 'Content-Type': 'application/json', Origin: values.WEB_URL, 'x-correlation-id': correlationId, ...(options.headers ?? {}) };
  const response = await fetch(base + path, { ...options, headers, signal: AbortSignal.timeout(15000) });
  const body = await response.json();
  results.push({ id, status: response.status, expected, correlationId, responseCorrelationId: response.headers.get('x-correlation-id'), pass: response.status === expected });
  assert.equal(response.status, expected, id + ': ' + body.message);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  if (body.error?.correlationId) assert.equal(body.error.correlationId, correlationId);
  return { response, data: body.data };
}
async function adminLogin(index) {
  const account = accounts.admins[index];
  return (await request('admin-login-' + index, '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username: account.username, password: account.password }) })).data.accessToken;
}
async function clientLogin(index) {
  const account = accounts.clients[index];
  const result = await request('client-login-' + index, '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
  const cookie = result.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie); return cookie;
}
const bearer = token => ({ authorization: 'Bearer ' + token });
function foreignToken(token, secret) {
  const [header, payload] = token.split('.'); const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  const next = Buffer.from(JSON.stringify({ ...claims, projectId: 'foreign-product' })).toString('base64url');
  const unsigned = header + '.' + next; return unsigned + '.' + createHmac('sha256', secret).update(unsigned).digest('base64url');
}
const output = resolve(root, '.artifacts/itrade-test'); mkdirSync(output, { recursive: true });
try {
  await withTestDatabase(async (_client, identity) => { results.push({ id: 'authenticated-test-database', pass: true, identity }); });
  await request('ready', '/ready', 200);
  await request('admin-anonymous', adminPath, 401);
  await request('client-anonymous', clientPath, 401);
  const admin = await adminLogin(0), headers = bearer(admin);
  const list = await request('plugin-catalog', '/admin/plugins', 200, { headers });
  const current = list.data.installations.find(p => p.pluginCode === 'ai-itrade');
  if (current?.status === 'enabled') await request('prepare-disabled', '/admin/plugins/ai-itrade/disable', 200, { method: 'POST', headers });
  const grantsBefore = await withTestDatabase(async client => (await client.query('SELECT count(*)::int AS count FROM public.sys_role_permission')).rows[0].count);
  await request('install', '/admin/plugins/ai-itrade/install', 201, { method: 'POST', headers, body: JSON.stringify({ version: '0.1.0' }) });
  await request('install-idempotent', '/admin/plugins/ai-itrade/install', 201, { method: 'POST', headers, body: JSON.stringify({ version: '0.1.0' }) });
  const grantsAfter = await withTestDatabase(async client => (await client.query('SELECT count(*)::int AS count FROM public.sys_role_permission')).rows[0].count);
  assert.equal(grantsAfter, grantsBefore, 'Installation must not grant roles'); results.push({ id: 'installation-no-role-grants', pass: true });
  await request('disabled-context', adminPath, 404, { headers });
  await request('enable', '/admin/plugins/ai-itrade/enable', 200, { method: 'POST', headers });
  await grantSyntheticOperator();
  const adminContext = await request('admin-authorized-context', adminPath, 200, { headers });
  assert.equal(adminContext.data.audience, 'admin'); assert.equal(adminContext.data.project.id, accounts.projectId);
  const menus = await request('actual-authorized-menu', '/admin/menus/my', 200, { headers });
  assert.ok(menus.data.some(menu => menu.path === '/admin/plugins/ai-itrade'));
  const operator = await adminLogin(1), denied = await adminLogin(2);
  await request('operator-context', adminPath, 200, { headers: bearer(operator) });
  await request('operator-lifecycle-denied', '/admin/plugins', 403, { headers: bearer(operator) });
  await request('ungranted-admin-denied', adminPath, 403, { headers: bearer(denied) });
  await request('bad-admin-token', adminPath, 401, { headers: bearer('invalid') });
  await request('foreign-admin-token', adminPath, 401, { headers: bearer(foreignToken(admin, values.JWT_SECRET)) });
  const cookie = await clientLogin(1), clientHeaders = { cookie, 'x-aij-workspace-id': accounts.workspaceIds[0] };
  await request('real-client-session', '/client/auth/me', 200, { headers: { cookie } });
  const clientContext = await request('client-authorized-context', clientPath, 200, { headers: clientHeaders });
  assert.equal(clientContext.data.currentScope.id, accounts.workspaceIds[0]); assert.equal(clientContext.data.identity.id, accounts.clients[1].id);
  await request('client-missing-scope', clientPath, 400, { headers: { cookie } });
  await request('client-foreign-scope', clientPath, 403, { headers: { cookie, 'x-aij-workspace-id': accounts.workspaceIds[1] } });
  const outsider = await clientLogin(3);
  await request('outsider-denied', clientPath, 403, { headers: { cookie: outsider, 'x-aij-workspace-id': accounts.workspaceIds[0] } });
  const token = cookie.slice(cookie.indexOf('=') + 1);
  await request('foreign-client-token', clientPath, 401, { headers: { cookie: cookie.slice(0, cookie.indexOf('=') + 1) + foreignToken(token, values.CLIENT_JWT_SECRET), 'x-aij-workspace-id': accounts.workspaceIds[0] } });
  await request('persisted-disable', '/admin/plugins/ai-itrade/disable', 200, { method: 'POST', headers });
  await request('disabled-client', clientPath, 404, { headers: clientHeaders });
  const disabledMenus = await request('disabled-menu-hidden', '/admin/menus/my', 200, { headers });
  assert.ok(!disabledMenus.data.some(menu => menu.path === '/admin/plugins/ai-itrade'));
  await request('restore-enabled', '/admin/plugins/ai-itrade/enable', 200, { method: 'POST', headers });
  await withTestDatabase(async client => {
    const { rows } = await client.query("SELECT module,action,request_summary FROM public.audit_log WHERE request_summary->>'correlationId' LIKE 'itrade-%' ORDER BY created_at DESC LIMIT 100");
    assert.ok(rows.some(r => r.action === 'login')); assert.ok(rows.some(r => r.module === 'plugin-runtime'));
    results.push({ id: 'persisted-correlated-audit', pass: true, rows: rows.length, modules: [...new Set(rows.map(r => r.module))] });
  });
  writeFileSync(resolve(output, 'authorized-contexts.json'), JSON.stringify({ admin: adminContext.data, client: clientContext.data, source: 'synthetic test accounts; real AIJ sessions, database and guards' }, null, 2) + '\n');
  const report = { status: 'PASS', at: new Date().toISOString(), tests: results.length, results };
  writeFileSync(resolve(output, 'real-acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ status: report.status, checks: results.length, database: 'ai_itrade_test', webUrl: values.WEB_URL, apiUrl: base }));
} catch (error) {
  writeFileSync(resolve(output, 'real-acceptance.json'), JSON.stringify({ status: 'FAIL', at: new Date().toISOString(), results, error: error.message }, null, 2) + '\n');
  console.error(error.message); process.exitCode = 1;
}
