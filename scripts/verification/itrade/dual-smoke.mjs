import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadTestState, root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';

const { values } = loadTestState(), accounts = readSyntheticCredentials();
const directory = resolve(root, '.artifacts/itrade-test'), results = [], trace = [];
mkdirSync(directory, { recursive: true });
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const run = 'it004-' + randomUUID();
async function request(id, path, expected, options = {}, web = false) {
  // Recheck ownership before each HTTP operation, including audit-producing reads.
  await withTestDatabase(async () => {});
  const correlationId = run + '-' + id, startedAt = new Date().toISOString();
  const url = (web ? values.WEB_URL : values.NEXT_PUBLIC_API_URL) + path;
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', Origin: values.WEB_URL, 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(30000) });
  const text = await response.text();
  let body; try { body = JSON.parse(text); } catch { body = null; }
  const item = { id, url, status: response.status, expected, correlationId, responseCorrelationId: response.headers.get('x-correlation-id'), cacheControl: response.headers.get('cache-control'), pass: response.status === expected };
  results.push(item); trace.push({ startedAt, ...item });
  assert.equal(response.status, expected, id);
  if (!web) assert.equal(item.responseCorrelationId, correlationId, id + ' correlation');
  if (expected === 401 || expected === 403) { assert.equal(body?.error?.correlationId, correlationId); assert.match(item.cacheControl, /private.*no-store/); }
  if (web) assert.ok(text.includes('AI-iTrade'), id + ' product entry');
  return { data: body?.data, response, correlationId };
}
async function adminLogin(index) {
  const { username, password } = accounts.admins[index];
  return (await request('admin-login-' + index, '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username, password }) })).data.accessToken;
}
const bearer = token => ({ authorization: 'Bearer ' + token });
try {
  await withTestDatabase(async (_client, identity) => results.push({ id: 'owned-test-database-identity', pass: true, identity }));
  const runtime = JSON.parse(readFileSync(resolve(directory, 'runtime.json'), 'utf8'));
  assert.equal(runtime.repository, root); assert.equal(runtime.environment, 'test'); assert.equal(runtime.database, 'ai_itrade_test');
  assert.match(runtime.node, /^24\./);
  for (const pid of runtime.children) { process.kill(pid, 0); }
  results.push({ id: 'owned-host-processes', pass: true, node: runtime.node, managerPid: runtime.managerPid, children: runtime.children });
  await request('health', '/health', 200); await request('ready', '/ready', 200); await request('plugin-health', '/plugins/ai-itrade/health', 200);
  await request('admin-entry', '/admin/plugins/ai-itrade', 200, {}, true); await request('client-entry', '/ai-itrade', 200, {}, true);
  const adminPath = '/plugins/ai-itrade/admin/context', clientPath = '/client/plugins/ai-itrade/context';
  await request('admin-anonymous', adminPath, 401); await request('client-anonymous', clientPath, 401);
  const operator = await adminLogin(1), headers = bearer(operator);
  const menu = await request('actual-admin-menu', '/admin/menus/my', 200, { headers });
  assert.ok(menu.data.some(row => row.path === '/admin/plugins/ai-itrade'));
  const context = await request('authorized-admin-context', adminPath, 200, { headers });
  assert.equal(context.data.project.id, accounts.projectId); assert.equal(context.data.plugin.enabled, true);
  const denied = await adminLogin(2); await request('ungranted-admin', adminPath, 403, { headers: bearer(denied) });
  const { email, password } = accounts.clients[1];
  const login = await request('client-login', '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email, password }) });
  const cookie = login.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie);
  const me = await request('client-me', '/client/auth/me', 200, { headers: { cookie } }); assert.equal(me.data.id, accounts.clients[1].id);
  const client = await request('authorized-client-context', clientPath, 200, { headers: { cookie, 'x-aij-workspace-id': accounts.workspaceIds[0] } });
  assert.equal(client.data.currentScope.id, accounts.workspaceIds[0]); assert.equal(client.data.plugin.enabled, true);
  await request('foreign-workspace', clientPath, 403, { headers: { cookie, 'x-aij-workspace-id': accounts.workspaceIds[1] } });
  await withTestDatabase(async db => {
    const ids = trace.map(row => row.correlationId);
    const { rows } = await db.query('SELECT module,action,request_summary->>\'correlationId\' AS "correlationId" FROM public.audit_log WHERE request_summary->>\'correlationId\'=ANY($1::text[])', [ids]);
    for (const id of ['admin-login-1', 'client-login', 'ungranted-admin']) assert.ok(rows.some(row => row.correlationId === run + '-' + id), 'Missing server audit correlation: ' + id);
    results.push({ id: 'server-audit-correlation', pass: true, rows });
  });
  writeFileSync(resolve(directory, 'IT-004-report.json'), JSON.stringify({ status: 'PASS', at: new Date().toISOString(), sourceSha, run, checks: results.length, results }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, sourceSha, evidence: '.artifacts/itrade-test/IT-004-report.json' }));
} catch (error) {
  writeFileSync(resolve(directory, 'IT-004-report.json'), JSON.stringify({ status: 'FAIL', at: new Date().toISOString(), sourceSha, run, results, error: error.message }, null, 2) + '\n');
  console.error(error.message); process.exitCode = 1;
} finally {
  // No passwords, tokens, cookies, request bodies or full auth responses enter evidence.
  writeFileSync(resolve(directory, 'IT-004-request-trace.jsonl'), trace.map(row => JSON.stringify(row)).join('\n') + '\n');
}
