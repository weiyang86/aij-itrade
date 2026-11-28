import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';
import { enterpriseAccountsPath } from '../../ai-itrade/enterprise-fixtures/main.mjs';
import { buildFixture } from '../../ai-itrade/enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), base = readSyntheticCredentials();
const fixture = buildFixture(base, JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'))), [a, b] = fixture.enterprises;
const run = 'b7-scope-' + randomUUID(), checks = [], scoped = [], tokens = new Map();
const api = '/plugins/ai-itrade/admin/access', path = (kind, action, enterprise) => `${api}/${kind}/${action}${enterprise ? '?enterpriseId=' + enterprise.id : ''}`;
const auth = index => ({ authorization: 'Bearer ' + tokens.get(index) });
async function request(name, path, expected, options = {}) {
  await withTestDatabase(async () => {}); const correlationId = run + '-' + checks.length;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options, headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(15000), redirect: 'error' });
  const body = await response.json(); assert.equal(response.status, expected, name + ': ' + response.status); assert.equal(response.headers.get('x-correlation-id'), correlationId);
  if (expected >= 400) assert.equal(body.data, null);
  checks.push({ name, expected, actual: response.status, correlationId }); if (path.startsWith(api)) scoped.push(correlationId);
  return { body, data: body.data, response };
}
async function login(index) { const account = base.admins[index]; tokens.set(index, (await request('admin-login-' + index, '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username: account.username, password: account.password }) })).data.accessToken); }
async function modify(table, id, column, value, operation) {
  assert.ok(['admin_workspace_grant', 'sys_permission', 'sys_user', 'client_workspace', 'ai_itrade_enterprise', 'project_profile'].includes(table));
  assert.ok(['status', 'namespace'].includes(column));
  const before = await withTestDatabase(async db => (await db.query(`SELECT ${column} FROM ${table} WHERE id=$1`, [id])).rows[0]); assert.ok(before);
  const write = data => withTestDatabase(async db => { await db.query('BEGIN'); try { await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))"); await db.query(`UPDATE ${table} SET ${column}=$2 WHERE id=$1`, [id, data]); await db.query('COMMIT'); } catch (e) { await db.query('ROLLBACK'); throw e; } });
  try { await write(value); await operation(); } finally { await write(before[column]); }
}
try {
  for (const kind of ['marketing', 'trade']) await request('anonymous-' + kind, path(kind, 'enterprises'), 401);
  for (const index of [0, 1, 2]) await login(index);
  for (const kind of ['marketing', 'trade']) {
    for (const [index, enterprise] of [[0, a], [1, b]]) {
      const directory = (await request(kind + '-explicit-directory-' + index, path(kind, 'enterprises'), 200, { headers: auth(index) })).data;
      assert.deepEqual(directory.enterprises.map(x => x.id), [enterprise.id]); assert.equal(directory.projectId, base.projectId);
      const context = (await request(kind + '-trusted-context-' + index, path(kind, 'context', enterprise), 200, { headers: auth(index) })).data;
      assert.equal(context.workspaceId, enterprise.workspaceId); assert.equal(context.enterpriseId, enterprise.id); assert.equal(context.access, 'read');
    }
    await request(kind + '-superadmin-without-foreign-grant', path(kind, 'context', b), 404, { headers: auth(0) });
    await request(kind + '-operator-cross-enterprise', path(kind, 'context', a), 404, { headers: auth(1) });
    await request(kind + '-ungranted-functional-permission', path(kind, 'enterprises'), 403, { headers: auth(2) });
    await request(kind + '-forged-enterprise', path(kind, 'context', { id: 'forged-enterprise' }), 404, { headers: auth(0) });
    await request(kind + '-forged-workspace-query', path(kind, 'context', a) + '&workspaceId=' + b.workspaceId, 400, { headers: auth(0) });
    await request(kind + '-directory-injection', path(kind, 'enterprises') + '?role=superadmin', 400, { headers: auth(0) });
  }
  const grant = await withTestDatabase(async db => (await db.query('SELECT id FROM admin_workspace_grant WHERE project_id=$1 AND sys_user_id=$2 AND workspace_id=$3', [base.projectId, base.admins[0].id, a.workspaceId])).rows[0]);
  await modify('admin_workspace_grant', grant.id, 'status', 'suspended', async () => {
    const directory = (await request('superadmin-revoked-grant-empty', path('marketing', 'enterprises'), 200, { headers: auth(0) })).data; assert.deepEqual(directory.enterprises, []);
    await request('superadmin-revoked-grant-context', path('marketing', 'context', a), 404, { headers: auth(0) });
  });
  await modify('admin_workspace_grant', grant.id, 'namespace', 'other-project:test', () => request('namespace-grant-rejected', path('marketing', 'context', a), 404, { headers: auth(0) }));
  for (const code of ['admin.workspace.read', 'plugin.ai-itrade.marketing-ledger.view']) {
    const permission = await withTestDatabase(async db => (await db.query('SELECT id FROM sys_permission WHERE permission_code=$1', [code])).rows[0]);
    await modify('sys_permission', permission.id, 'status', 'disabled', () => request('revoked-' + code, path('marketing', 'context', b), 403, { headers: auth(1) }));
  }
  await modify('sys_user', base.admins[0].id, 'status', 'disabled', () => request('disabled-account-old-session', path('marketing', 'context', a), 401, { headers: auth(0) }));
  await modify('client_workspace', a.workspaceId, 'status', 'disabled', () => request('disabled-workspace', path('marketing', 'context', a), 404, { headers: auth(0) }));
  await modify('ai_itrade_enterprise', a.id, 'status', 'disabled', () => request('disabled-enterprise', path('marketing', 'context', a), 404, { headers: auth(0) }));
  await modify('project_profile', base.projectId, 'status', 'disabled', () => request('disabled-project', path('marketing', 'context', a), 503, { headers: auth(0) }));
  const client = (await request('client-login-for-token-kind', '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: base.clients[0].email, password: base.clients[0].password }) })).response;
  const cookie = client.headers.getSetCookie().find(x => x.startsWith('ai_itrade_test_client_session='))?.split(';')[0]; assert.ok(cookie);
  await request('client-token-cannot-enter-admin', path('marketing', 'enterprises'), 401, { headers: { authorization: 'Bearer ' + cookie.slice(cookie.indexOf('=') + 1) } });
  const suffix = randomUUID().replaceAll('-', ''), name = 'b7_scope_audit_' + suffix;
  await withTestDatabase(async db => { await db.query(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module='ai-itrade-admin' AND NEW.status='success' AND NEW.request_summary->>'correlationId' LIKE '${run}%' THEN RAISE EXCEPTION 'synthetic audit fault'; END IF; RETURN NEW; END $$`); await db.query(`CREATE TRIGGER ${name} BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ${name}()`); });
  try { await request('original-audit-failure-zero-business-data', path('marketing', 'context', a), 503, { headers: auth(0) }); }
  finally { await withTestDatabase(async db => { await db.query(`DROP TRIGGER ${name} ON audit_log`); await db.query(`DROP FUNCTION ${name}()`); }); }
  await request('restored-original-read', path('marketing', 'context', a), 200, { headers: auth(0) });
  await request('real-logout', '/auth/logout', 200, { method: 'POST', headers: auth(0) });
  await request('revoked-old-session', path('marketing', 'context', a), 401, { headers: auth(0) }); await login(0);
  await request('real-relogin-restored-scope', path('marketing', 'context', a), 200, { headers: auth(0) });
  const rows = await withTestDatabase(async db => (await db.query("SELECT request_summary->>'correlationId' AS cid,count(*)::int AS count FROM audit_log WHERE module='ai-itrade-admin' AND request_summary->>'correlationId'=ANY($1::text[]) GROUP BY 1", [scoped])).rows);
  for (const cid of scoped) assert.equal(rows.find(x => x.cid === cid)?.count, 1, 'Exactly one original Admin business audit per request');
  checks.push({ name: 'all-admin-scope-cids-have-one-original-audit', pass: true, requests: scoped.length });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-admin-scope-http.json'), JSON.stringify({ status: 'PASS', run, checks, layer: 'real Admin HTTP + PostgreSQL + original grants/session/RBAC/audit', noLedgerEntryOpened: true }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, scopeRequests: scoped.length }));
} catch (error) {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-admin-scope-http.json'), JSON.stringify({ status: 'FAIL', run, checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message })); process.exitCode = 1;
}
