import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState, validateTestValues } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';

const { values } = loadTestState(), namespace = validateTestValues(values).namespace;
const base = readSyntheticCredentials();
const require = createRequire(resolve(root, 'apps/api/package.json'));
require('ts-node').register({ project: resolve(root, 'apps/api/tsconfig.json'), transpileOnly: true });
const { PrismaClient } = require('@prisma/client');
const { changeClientAccountStatusInTransaction } = require(resolve(root, 'apps/api/src/admin-clients/account-status'));
const prisma = new PrismaClient({ datasources: { db: { url: values.TEST_DATABASE_URL } } });
const run = 'status-' + randomUUID(), results = [], trace = [], target = base.clients[2], raceTarget = base.clients[1];
const endpoint = '/admin/clients/status', bearer = token => ({ authorization: 'Bearer ' + token });
const rootAccount = base.admins[0]; let rootToken, temporaryGrant, savedIdentity, savedRaceIdentity, foreignMemberId;
async function request(id, path, expected, options = {}) {
  if (options.method && options.method !== 'GET') await withTestDatabase(async () => {});
  const correlationId = run + '-' + id;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options,
    headers: { 'Content-Type': 'application/json', Origin: values.WEB_URL, 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(20000) });
  const pass = Array.isArray(expected) ? expected.includes(response.status) : response.status === expected;
  const item = { id, path, status: response.status, expected, correlationId, pass };
  results.push(item); trace.push(item); assert.ok(pass, id + ': expected ' + JSON.stringify(expected) + ', received ' + response.status);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  return { data: (await response.json()).data, response, correlationId };
}
async function admin(index) {
  const { username, password } = base.admins[index];
  return (await request('admin-login-' + index, '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username, password }) })).data.accessToken;
}
async function client(account, id, expected = 200) {
  const result = await request(id, '/client/auth/login', expected, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
  return { ...result, cookie: result.response.headers.get('set-cookie')?.split(';')[0] };
}
function payload(account, status, password = rootAccount.password) { return { memberId: account.id, target: status, currentPassword: password }; }
async function change(id, account, status, expected = 200, headers = bearer(rootToken), password = rootAccount.password, additional = {}) {
  return request(id, endpoint, expected, { method: 'PATCH', headers, body: JSON.stringify({ ...payload(account, status, password), ...additional }) });
}
async function state(id) { return withTestDatabase(async db => (await db.query('SELECT status,token_version,email_verified_at,password_hash FROM member_user WHERE id=$1', [id])).rows[0]); }
try {
  await withTestDatabase(async (_db, identity) => results.push({ id: 'owned-test-target', identity, pass: true }));
  savedIdentity = await state(target.id); assert.equal(savedIdentity.status, 'active'); assert.ok(savedIdentity.email_verified_at);
  savedRaceIdentity = await state(raceTarget.id); assert.equal(savedRaceIdentity.status, 'active'); assert.ok(savedRaceIdentity.email_verified_at);
  await request('anonymous-account-write', endpoint, 401, { method: 'PATCH', body: JSON.stringify(payload(target, 'disabled')) });
  rootToken = await admin(0); const ordinary = await admin(2);
  await change('ordinary-role-write-denied', target, 'disabled', 403, bearer(ordinary));
  // A temporary read-only grant is confined to this owned synthetic role, and removed in finally.
  await withTestDatabase(async () => {
    const permission = await prisma.sysPermission.findUniqueOrThrow({ where: { permissionCode: 'admin.client.read' } });
    const where = { roleId_permissionId: { roleId: base.admins[1].roleId, permissionId: permission.id } };
    if (!(await prisma.sysRolePermission.findUnique({ where }))) temporaryGrant = await prisma.sysRolePermission.create({ data: { roleId: base.admins[1].roleId, permissionId: permission.id } });
  });
  const reader = await admin(1);
  await request('reader-can-read-directory', '/admin/clients', 200, { headers: bearer(reader) });
  await change('reader-cannot-manage', target, 'disabled', 403, bearer(reader));
  await change('current-password-required', target, 'disabled', 401, bearer(rootToken), 'not-current-admin-password');
  await change('unknown-member-rejected', { id: randomUUID() }, 'disabled', 404);
  // Negative-only historical fixture: no password, no JWT ever issued, foreign namespace and expired/revoked session.
  await withTestDatabase(async () => {
    foreignMemberId = await prisma.$transaction(async tx => {
      const member = await tx.memberUser.create({ data: { nickname: 'B3 foreign namespace negative fixture', status: 'active' }, select: { id: true } });
      const past = new Date(Date.now() - 3600000);
      await tx.clientAuthSession.create({ data: { memberId: member.id, namespace: 'foreign:negative-fixture', status: 'revoked', revokedAt: past, issuedAt: past, expiresAt: past,
        deviceHash: 'negative-fixture-no-token', deviceSummary: 'Synthetic negative fixture; no JWT issued', ipHash: 'negative-fixture-no-ip' } });
      return member.id;
    });
  });
  await change('foreign-namespace-member-rejected', { id: foreignMemberId }, 'disabled', 404);
  await change('cannot-self-report-namespace', target, 'disabled', 400, bearer(rootToken), rootAccount.password, { namespace: 'foreign:test' });
  const browserLogin = await request('actual-browser-session', '/auth/browser-login', 200, { method: 'POST', headers: { 'X-AIJ-Client': 'web' }, body: JSON.stringify({ username: rootAccount.username, password: rootAccount.password }) });
  const adminCookie = browserLogin.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(adminCookie);
  const browserSession = await request('browser-csrf-from-real-session', '/auth/session', 200, { headers: { cookie: adminCookie } });
  assert.ok(browserSession.data.csrfToken);
  await change('browser-missing-csrf', target, 'disabled', 403, { cookie: adminCookie });
  await change('browser-foreign-origin', target, 'disabled', 403, { cookie: adminCookie, 'X-AIJ-CSRF': browserSession.data.csrfToken, Origin: 'https://foreign.invalid', 'sec-fetch-site': 'cross-site' });
  assert.equal((await state(target.id)).status, 'active');
  const old = await client(target, 'client-before-disable'); assert.ok(old.cookie);
  await request('old-cookie-before-disable', '/client/auth/me', 200, { headers: { cookie: old.cookie } });
  const before = await state(target.id);
  const concurrent = await Promise.all([change('disable-concurrent-1', target, 'disabled'), change('disable-concurrent-2', target, 'disabled')]);
  assert.deepEqual(concurrent.map(x => x.data.changed).sort(), [false, true]);
  const disabled = await state(target.id); assert.equal(disabled.status, 'disabled'); assert.equal(disabled.token_version, before.token_version + 1);
  assert.ok(disabled.password_hash === savedIdentity.password_hash, 'Password hash unchanged');
  await request('old-cookie-after-disable', '/client/auth/me', 401, { headers: { cookie: old.cookie } });
  await client(target, 'disabled-new-login-denied', 401);
  const enabled = await change('enable-verified-account', target, 'active'); assert.equal(enabled.data.revokedSessions, 0);
  assert.equal((await state(target.id)).token_version, disabled.token_version);
  await request('enable-does-not-restore-old-cookie', '/client/auth/me', 401, { headers: { cookie: old.cookie } });
  const fresh = await client(target, 'new-login-after-enable'); assert.ok(fresh.cookie);
  const home = await withTestDatabase(async db => (await db.query('SELECT home_enterprise_id FROM ai_itrade_member_home WHERE project_id=$1 AND member_id=$2', [base.projectId, target.id])).rows[0]);
  const workspace = await request('fresh-session-gets-own-assigned-records', '/client/plugins/ai-itrade/enterprise-context?enterpriseId=' + home.home_enterprise_id, 200, { headers: { cookie: fresh.cookie } });
  const expectedRecords = await withTestDatabase(async db => (await db.query(`
    SELECT r.id,r.source_ref FROM ai_itrade_scoped_record r
    WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.status='active'
      AND (r.owner_member_id=$3 OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a
        WHERE a.project_id=r.project_id AND a.enterprise_id=r.enterprise_id AND a.record_id=r.id AND a.member_id=$3))`, [base.projectId, home.home_enterprise_id, target.id])).rows);
  // Keep the original two B3 fixtures exact, while also checking every persisted B6 record.
  assert.equal(expectedRecords.filter(row => row.source_ref.startsWith('urn:ai-itrade:synthetic:b3-c1:v1:')).length, 2);
  assert.deepEqual(workspace.data.records.map(row => row.id).sort(), expectedRecords.map(row => row.id).sort());
  assert.ok(workspace.data.records.every(row => ['own', 'assigned'].includes(row.access)));
  // Negative verification/status fixtures use an already namespace-bound synthetic member, and restore exact metadata.
  const baseline = await state(target.id);
  try {
    await withTestDatabase(db => db.query('UPDATE member_user SET status=$1,email_verified_at=NULL WHERE id=$2', ['pending_verification', target.id]));
    await change('pending-cannot-be-activated', target, 'active', 409);
    await withTestDatabase(db => db.query('UPDATE member_user SET status=$1 WHERE id=$2', ['disabled', target.id]));
    await change('disabled-unverified-cannot-be-activated', target, 'active', 409);
  } finally { await withTestDatabase(db => db.query('UPDATE member_user SET status=$1,email_verified_at=$2 WHERE id=$3', [baseline.status, baseline.email_verified_at, target.id])); }
  // Existing home/grants and identity credentials are never rewritten by the private helper.
  const rollbackCorrelation = run + '-pg-rollback';
  await withTestDatabase(async (_db, identity) => {
    const [actual] = await prisma.$queryRaw`SELECT current_database() AS database,current_user AS username`;
    assert.equal(actual.database, identity.database); assert.equal(actual.username, identity.user);
    let actualMutationReached = false;
    await assert.rejects(prisma.$transaction(async tx => {
      const changed = await changeClientAccountStatusInTransaction(tx, { memberId: target.id, namespace, target: 'disabled', operatorId: rootAccount.id, correlationId: rollbackCorrelation });
      assert.equal(changed.changed, true);
      assert.equal((await tx.memberUser.findUniqueOrThrow({ where: { id: target.id } })).status, 'disabled');
      actualMutationReached = true;
      await tx.$queryRaw`SELECT 1/0`;
    }), error => error.code === 'P2010' && error.meta?.code === '22012');
    assert.equal(actualMutationReached, true);
  });
  const rolledBack = await state(target.id); assert.equal(rolledBack.status, baseline.status); assert.equal(rolledBack.token_version, baseline.token_version);
  await request('rollback-retains-usable-session', '/client/auth/me', 200, { headers: { cookie: fresh.cookie } });
  await withTestDatabase(async db => assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM audit_log WHERE request_summary->>\'correlationId\'=$1', [rollbackCorrelation])).rows[0].count, 0));
  results.push({ id: 'real-pg-write-and-audit-rollback-after-database-error', pass: true });
  const raceBefore = await state(raceTarget.id); assert.equal(raceBefore.status, 'active');
  const [raceLogin] = await Promise.all([client(raceTarget, 'login-racing-disable', [200, 401]), change('disable-racing-login', raceTarget, 'disabled')]);
  if (raceLogin.cookie) await request('racing-login-cookie-invalid-after-disable', '/client/auth/me', 401, { headers: { cookie: raceLogin.cookie } });
  await change('restore-race-account', raceTarget, 'active');
  assert.equal((await state(raceTarget.id)).token_version, raceBefore.token_version + 1);
  const rootContext = await request('admin-authorized-account-entry', '/plugins/ai-itrade/admin/context', 200, { headers: bearer(rootToken) });
  assert.ok(rootContext.data.navigationItems.some(x => x.href === '/auth/clients' && x.permission === 'admin.client.read'));
  const row = (await request('status-readback', '/admin/clients?memberId=' + target.id, 200, { headers: bearer(rootToken) })).data;
  assert.equal(row.items.length, 1); assert.equal(row.items[0].status, 'active'); assert.equal(row.items[0].id, target.id);
  for (const [eventId, action, status, module] of [
    ['disable-concurrent-1', 'admin_account_disabled', 'success', 'client-auth'],
    ['enable-verified-account', 'admin_account_enabled', 'success', 'client-auth'],
    ['pending-cannot-be-activated', 'admin_account_status_denied', 'failed', 'client-auth'],
    ['current-password-required', 'admin_client_account_reauthentication_failed', 'failed', 'auth']
  ]) {
    const page = (await request('audit-' + eventId, '/admin/logs?correlationId=' + run + '-' + eventId + '&module=' + module + '&action=' + action, 200, { headers: bearer(rootToken) })).data;
    assert.equal(page.total, 1); const audit = page.items[0]; assert.equal(audit.action, action); assert.equal(audit.method, 'PATCH'); assert.equal(audit.status, status); assert.equal(audit.path, '/api/admin/clients/status');
    assert.equal(audit.requestSummary.correlationId, '[REDACTED]');
    for (const secret of [target.password, rootAccount.password, rootToken, adminCookie]) assert.ok(!JSON.stringify(audit).includes(secret), 'No credential leaked');
  }
  writeFileSync(resolve(root, '.artifacts/itrade-test/B3-account-status-http.json'), JSON.stringify({ status: 'PASS', at: new Date().toISOString(), checks: results.length, results, syntheticOnly: true, realDatabaseRollback: true, noUnverifiedActivation: true }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, realDatabaseRollback: true, noUnverifiedActivation: true }));
} catch (error) {
  let message = error.message;
  for (const secret of [values.TEST_DATABASE_URL, new URL(values.TEST_DATABASE_URL).password, rootAccount.password, target.password, rootToken].filter(Boolean)) message = message.split(secret).join('[REDACTED]');
  writeFileSync(resolve(root, '.artifacts/itrade-test/B3-account-status-http.json'), JSON.stringify({ status: 'FAIL', results, error: message }, null, 2) + '\n'); console.error(message); process.exitCode = 1;
} finally {
  // These are owned synthetic fixtures. Keep token-version increments and revocations; restore only active status/verification metadata if a test failed midway.
  await withTestDatabase(async () => {
    if (temporaryGrant) await prisma.sysRolePermission.deleteMany({ where: { id: temporaryGrant.id } });
    if (savedIdentity) await prisma.memberUser.update({ where: { id: target.id }, data: { status: savedIdentity.status, emailVerifiedAt: savedIdentity.email_verified_at } });
    if (savedRaceIdentity) await prisma.memberUser.update({ where: { id: raceTarget.id }, data: { status: savedRaceIdentity.status } });
    if (foreignMemberId) {
      await prisma.clientAuthSession.deleteMany({ where: { memberId: foreignMemberId, namespace: 'foreign:negative-fixture' } });
      await prisma.memberUser.deleteMany({ where: { id: foreignMemberId } });
    }
  });
  await prisma.$disconnect();
  writeFileSync(resolve(root, '.artifacts/itrade-test/B3-account-status-trace.jsonl'), trace.map(x => JSON.stringify(x)).join('\n') + '\n');
}
