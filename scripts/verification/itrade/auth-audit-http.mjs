import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadTestState, privateJson, directory as privateDirectory, root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';

const { values } = loadTestState(), base = readSyntheticCredentials(), run = 'it006-' + randomUUID();
const trace = [], results = [], evidence = resolve(root, '.artifacts/itrade-test/B3-auth-audit-http.json');
const pendingFile = resolve(privateDirectory, 'b3-pending-account.json');
const pending = existsSync(pendingFile) ? JSON.parse(readFileSync(pendingFile, 'utf8')) : {
  instanceId: base.instanceId, email: 'itrade-b3-pending-' + base.instanceId + '@example.test', password: randomBytes(24).toString('base64url') + 'Ab1'
};
assert.equal(pending.instanceId, base.instanceId);
async function request(id, path, expected, options = {}) {
  if (options.method && options.method !== 'GET') await withTestDatabase(async () => {});
  const correlationId = run + '-' + id;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options,
    headers: { 'Content-Type': 'application/json', Origin: values.WEB_URL, 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(15000) });
  const item = { id, path, status: response.status, expected, correlationId, pass: response.status === expected };
  trace.push(item); results.push(item); assert.equal(response.status, expected, id); assert.equal(response.headers.get('x-correlation-id'), correlationId);
  const body = await response.json(); return { data: body.data, response, correlationId };
}
const bearer = token => ({ authorization: 'Bearer ' + token });
async function admin(index) {
  const { username, password } = base.admins[index];
  return (await request('admin-login-' + index, '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username, password }) })).data.accessToken;
}
try {
  await withTestDatabase(async (_db, identity) => results.push({ id: 'owned-test-target', identity, pass: true }));
  privateJson(pendingFile, pending);
  await request('anonymous-log-query', '/admin/logs', 401);
  const rootToken = await admin(0), ordinary = await admin(2);
  await request('ordinary-role-log-query-denied', '/admin/logs', 403, { headers: bearer(ordinary) });
  const account = base.clients[1];
  const login = await request('actual-client-login', '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
  const cookie = login.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie);
  const directory = await request('directory-read', '/client/plugins/ai-itrade/enterprises', 200, { headers: { cookie } });
  const company = directory.data.enterprises.find(row => row.id === directory.data.homeEnterpriseId); assert.ok(company);
  const context = await request('context-read', '/client/plugins/ai-itrade/enterprise-context?enterpriseId=' + company.id, 200, { headers: { cookie } });
  const forged = randomUUID();
  const denied = await request('context-denied', '/client/plugins/ai-itrade/enterprise-context?enterpriseId=' + forged, 403, { headers: { cookie } });
  const passwordFailure = await request('password-change-denied', '/client/auth/password', 401, { method: 'PATCH', headers: { cookie }, body: JSON.stringify({ currentPassword: 'wrong-current-password', newPassword: 'UnusedCandidate123' }) });
  await request('registration-accepted-pending', '/client/auth/register', 202, { method: 'POST', body: JSON.stringify({ email: pending.email, nickname: 'B3 纯合成待验证账号', password: pending.password }) });
  await request('verification-request-accepted-is-not-delivery', '/client/auth/email/verification/request', 202, { method: 'POST', body: JSON.stringify({ email: pending.email }) });
  await request('pending-account-cannot-login', '/client/auth/login', 401, { method: 'POST', body: JSON.stringify({ email: pending.email, password: pending.password }) });
  await request('phone-is-not-an-authenticated-identity', '/client/auth/login', 400, { method: 'POST', body: JSON.stringify({ mobile: '+8600000000000', password: 'NoRealPhoneCredential1' }) });
  const events = [
    [directory, 'ai-itrade-enterprise', 'directory.read', 'success', 'GET', '/api/client/plugins/ai-itrade/enterprises'],
    [context, 'ai-itrade-enterprise', 'context.read', 'success', 'GET', '/api/client/plugins/ai-itrade/enterprise-context'],
    [denied, 'ai-itrade-enterprise', 'context.read', 'failed', 'GET', '/api/client/plugins/ai-itrade/enterprise-context'],
    [passwordFailure, 'client-auth', 'password_change_failed', 'failed', 'PATCH', '/api/client/auth/password']
  ];
  const registration = trace.find(row => row.id === 'registration-accepted-pending');
  events.push([registration, 'client-auth', 'registration_requested', 'success', 'POST', '/api/client/auth/register']);
  for (const [event, module, action, status, method, path] of events) {
    const page = (await request('query-' + event.correlationId.slice(run.length + 1), '/admin/logs?correlationId=' + event.correlationId, 200, { headers: bearer(rootToken) })).data;
    assert.equal(page.total, 1); const row = page.items[0];
    assert.equal(row.module, module); assert.equal(row.action, action); assert.equal(row.status, status); assert.equal(row.method, method); assert.equal(row.path, path);
    assert.equal(row.requestSummary.correlationId, '[REDACTED]'); assert.equal(row.redacted, true);
    if (module === 'ai-itrade-enterprise') assert.equal(row.resourceId, event === directory ? null : '[REDACTED]');
    const serialized = JSON.stringify(row);
    for (const forbidden of [account.password, pending.password, pending.email, cookie, forged]) assert.ok(!serialized.includes(forbidden));
    const detail = (await request('detail-' + row.id, '/admin/logs/' + row.id, 200, { headers: bearer(rootToken) })).data;
    assert.equal(detail.id, row.id); assert.equal(detail.action, action);
  }
  await withTestDatabase(async db => {
    const member = (await db.query('SELECT id,status,email_verified_at,password_hash FROM member_user WHERE email=$1', [pending.email])).rows[0];
    assert.equal(member.status, 'pending_verification'); assert.equal(member.email_verified_at, null);
    const tokenCount = (await db.query('SELECT COUNT(*)::int AS count FROM client_auth_one_time_token WHERE member_id=$1', [member.id])).rows[0].count;
    const sessions = (await db.query('SELECT COUNT(*)::int AS count FROM client_auth_session WHERE member_id=$1', [member.id])).rows[0].count;
    const homes = (await db.query('SELECT COUNT(*)::int AS count FROM ai_itrade_member_home WHERE member_id=$1', [member.id])).rows[0].count;
    assert.equal(tokenCount, 0); assert.equal(sessions, 0); assert.equal(homes, 0);
    results.push({ id: 'registration-202-never-means-email-delivery-or-authentication', pass: true, status: member.status, verificationTokens: tokenCount, sessions, homes });
    const failed = (await db.query('SELECT status FROM audit_log WHERE module=$1 AND request_summary->>\'correlationId\'=$2', ['ai-itrade-enterprise', denied.correlationId])).rows;
    assert.deepEqual(failed.map(row => row.status), ['failed']);
  });
  writeFileSync(evidence, JSON.stringify({ status: 'PASS', run, at: new Date().toISOString(), results, checks: results.length, phoneAndRealDelivery: 'NOT_CONFIGURED; no mock success', syntheticOnly: true }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, phoneAndRealDelivery: 'BLOCKED', pendingRegistrationNeverAuthenticated: true }));
} catch (error) {
  writeFileSync(evidence, JSON.stringify({ status: 'FAIL', run, results, error: error.message }, null, 2) + '\n'); console.error(error.message); process.exitCode = 1;
} finally {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B3-auth-audit-trace.jsonl'), trace.map(row => JSON.stringify(row)).join('\n') + '\n');
}
