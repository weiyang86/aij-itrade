// Root-only original ClientAuth and actual local SMTP acceptance; passwords/tokens stay in ignored private state.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { directory, root, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
const action = process.argv[2]; assert.equal(process.argv.length, 3);
assert.ok(['prepare', 'verify-registration', 'verify-reset'].includes(action));
const statePath = resolve(directory, 'B12-portal-account.json');
const evidencePath = resolve(root, '.artifacts/itrade-test/B12-account-http.json');
const { values } = loadTestState();
if (action === 'prepare') {
  if (!existsSync(statePath)) privateJson(statePath, { email: 'b12-portal-' + randomUUID() + '@example.test', nickname: 'B12 合成门户客户',
    password: 'B12a' + randomBytes(14).toString('hex'), newPassword: 'B12b' + randomBytes(14).toString('hex'), createdAt: new Date().toISOString() }, true);
  console.log(JSON.stringify({ status: 'PREPARED', accountFile: statePath, credentialsReported: false, databaseWrites: 0 }));
} else {
  const account = JSON.parse(readFileSync(statePath, 'utf8'));
  assert.match(account.email, /^b12-portal-[a-f0-9-]{36}@example\.test$/);
  const prior = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath, 'utf8')) : { checks: [], requests: [], receipts: [] };
  const checks = prior.checks, requests = prior.requests, receipts = prior.receipts;
  const invocation = 'b12_account_' + randomUUID().replaceAll('-', '');
  let stage = action;
  async function request(name, path, status, body, cookie) {
    await withTestDatabase(async () => {});
    const correlationId = invocation + '_' + name;
    const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000), redirect: 'error',
      headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const row = { name, path, expected: status, status: response.status, correlationId, pass: false }; requests.push(row);
    assert.equal(response.status, status); assert.equal(response.headers.get('x-correlation-id'), correlationId);
    const result = await response.json();
    assert.ok(!JSON.stringify(result).includes(account.password) && !JSON.stringify(result).includes(account.newPassword));
    row.pass = true;
    return { data: result.data, cookie: response.headers.getSetCookie().find(value => value.startsWith('ai_itrade_test_client_session='))?.split(';')[0] };
  }
  function receive(purpose) {
    const inbox = resolve(directory, 'smtp/inbox'), matches = [];
    for (const file of readdirSync(inbox).filter(name => /^[a-f0-9-]{36}\.json$/.test(name))) {
      const receipt = JSON.parse(readFileSync(resolve(inbox, file), 'utf8'));
      if (!receipt.envelope.rcptTo.some(row => row.address === account.email)) continue;
      const decoded = Buffer.from(receipt.raw, 'base64').toString('utf8').replace(/=\r?\n/g, '')
        .replace(/=([a-fA-F0-9]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      const route = purpose === 'reset' ? 'reset-password' : 'verify-email';
      const token = new RegExp('http://127\\.0\\.0\\.1:4775/client/' + route + '#token=([A-Za-z0-9_-]{40,100})').exec(decoded)?.[1];
      if (token) matches.push({ file, receivedAt: receipt.receivedAt, token });
    }
    matches.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)); assert.ok(matches.length, 'Actual local SMTP receipt required');
    const chosen = matches[0]; assert.ok(chosen.receivedAt >= account.createdAt);
    receipts.push({ purpose, inboxFile: chosen.file, receivedAt: chosen.receivedAt, actualSmtpDiskReceipt: true });
    return chosen.token;
  }
  try {
    if (action === 'verify-registration') {
      stage = 'actual-registration-receipt-and-one-time-verification';
      const token = receive('verification');
      await request('pending_login', '/client/auth/login', 401, { email: account.email, password: account.password });
      await request('verification', '/client/auth/email/verification/confirm', 200, { token });
      await request('verification_replay', '/client/auth/email/verification/confirm', 400, { token });
      await request('invalid_verification', '/client/auth/email/verification/confirm', 400, { token: 'not-a-valid-issued-token' });
      const login = await request('verified_login', '/client/auth/login', 200, { email: account.email, password: account.password });
      assert.ok(login.cookie); account.preResetCookie = login.cookie;
      const me = await request('verified_session', '/client/auth/me', 200, undefined, login.cookie);
      assert.equal(me.data.email, account.email); account.memberId = me.data.id;
      await withTestDatabase(async db => {
        assert.equal((await db.query('SELECT 1 FROM client_workspace_membership WHERE member_id=$1 AND deleted_at IS NULL', [account.memberId])).rowCount, 0);
      });
      checks.push({ name: 'native-register-original-SMTP-verification-real-session-no-automatic-workspace', status: 'PASS' });
    } else {
      stage = 'actual-reset-receipt-one-time-reset-and-session-revocation';
      assert.ok(account.memberId && account.preResetCookie);
      const token = receive('reset');
      await request('reset', '/client/auth/password/reset/confirm', 200, { token, newPassword: account.newPassword });
      await request('reset_replay', '/client/auth/password/reset/confirm', 400, { token, newPassword: account.password });
      await request('invalid_reset', '/client/auth/password/reset/confirm', 400, { token: 'not-a-valid-issued-token', newPassword: account.newPassword });
      await request('old_session', '/client/auth/me', 401, undefined, account.preResetCookie);
      await request('old_password', '/client/auth/login', 401, { email: account.email, password: account.password });
      const login = await request('new_password', '/client/auth/login', 200, { email: account.email, password: account.newPassword });
      assert.ok(login.cookie); account.newCookie = login.cookie;
      await request('new_session', '/client/auth/me', 200, undefined, login.cookie);
      const audit = await withTestDatabase(async db => (await db.query("SELECT action FROM audit_log WHERE module='client-auth' AND resource_id=$1", [account.memberId])).rows);
      for (const action of ['registration_requested', 'email_verified', 'login', 'password_reset_completed']) assert.ok(audit.some(row => row.action === action));
      checks.push({ name: 'native-forgot-original-SMTP-reset-new-login-old-password-and-session-denied-audit', status: 'PASS' });
    }
    privateJson(statePath, account);
  } catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
  const result = { status: checks.some(row => row.status === 'FAIL') ? 'FAIL' : checks.length === 2 ? 'PASS' : 'REGISTRATION_VERIFIED_RESET_PENDING',
    checks, requests, receipts, memberId: account.memberId, synthetic: true, newModelRequests: 0, tokenConfirmationLayer: 'original real HTTP',
    nativeLayer: 'existing register and forgot forms, login entry, current runtime; native evidence is separate',
    inheritedNegatives: 'unchanged B5 expiry/supersession/rate/cross-product original owner target evidence; no repeated limit exhaustion' };
  writeFileSync(evidencePath, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, checks: checks.length, requests: requests.length, receiptCount: receipts.length, secretsReported: false }));
}
