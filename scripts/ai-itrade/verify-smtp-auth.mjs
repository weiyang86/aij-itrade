import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, loadTestState, privateJson } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), id = randomUUID(), checks = [];
const account = { email: 'b5-' + id + '@example.test', nickname: 'B5 合成邮件客户', password: 'B5a' + randomBytes(15).toString('hex'), newPassword: 'B5b' + randomBytes(15).toString('hex') };
const inbox = resolve(directory, 'smtp/inbox');
const messageFiles = () => readdirSync(inbox).filter(name => /^[a-f0-9-]{36}\.json$/.test(name));
async function request(name, path, status, body, cookie) {
  await withTestDatabase(async () => {}); // Before every HTTP with possible database effects.
  const cid = 'b5-' + id + '-' + name;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method: body ? 'POST' : 'GET', headers: { Origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': cid, ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  checks.push({ name, path, expected: status, actual: response.status, correlationId: cid });
  assert.equal(response.status, status, name); assert.equal(response.headers.get('x-correlation-id'), cid, name + ' correlation');
  assert.equal(JSON.stringify(result).includes(account.password), false, 'Password must not be returned');
  return { data: result.data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function receive(before, purpose) {
  for (let attempt = 0; attempt < 20; attempt++) {
    for (const file of messageFiles().filter(file => !before.has(file))) {
      const receipt = JSON.parse(readFileSync(resolve(inbox, file), 'utf8'));
      if (!receipt.envelope.rcptTo.some(row => row.address === account.email)) continue;
      const raw = Buffer.from(receipt.raw, 'base64').toString('utf8');
      // Decode standard quoted-printable bodies without printing mail or token.
      const decoded = raw.replace(/=\r?\n/g, '').replace(/=([a-fA-F0-9]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      const route = purpose === 'reset' ? 'reset-password' : 'verify-email';
      const match = new RegExp('http://127\\.0\\.0\\.1:4775/client/' + route + '#token=([A-Za-z0-9_-]{40,100})').exec(decoded);
      if (match) { checks.push({ name: purpose + '-actual-smtp-receipt', pass: true, inboxFile: file }); return match[1]; }
    }
    await new Promise(done => setTimeout(done, 200));
  }
  throw new Error('Expected synthetic SMTP receipt was not found');
}
const auth = '/client/auth';
await request('anonymous-me', auth + '/me', 401);
await request('register', auth + '/register', 202, { email: account.email, nickname: account.nickname, password: account.password });
await request('pending-login-denied', auth + '/login', 401, { email: account.email, password: account.password });
let before = new Set(messageFiles());
await request('request-verification', auth + '/email/verification/request', 202, { email: account.email });
const expiredToken = await receive(before, 'verification');
// Negative-only fixture: expire a token issued and actually delivered by the API.
// Never activate an account, mint a token or manufacture authentication success.
await withTestDatabase(async client => {
  const expired = await client.query('UPDATE client_auth_one_time_token SET expires_at=now()-interval \'1 second\' WHERE member_id=(SELECT id FROM member_user WHERE email=$1) AND consumed_at IS NULL AND revoked_at IS NULL AND deleted_at IS NULL RETURNING id', [account.email]);
  assert.equal(expired.rowCount, 1);
});
await request('expired-verification-denied', auth + '/email/verification/confirm', 400, { token: expiredToken });
before = new Set(messageFiles());
await request('resend-verification', auth + '/email/verification/request', 202, { email: account.email });
const verificationToken = await receive(before, 'verification');
assert.notEqual(verificationToken, expiredToken, 'Resend must issue a fresh token');
await request('superseded-token-denied', auth + '/email/verification/confirm', 400, { token: expiredToken });
await request('confirm-verification', auth + '/email/verification/confirm', 200, { token: verificationToken });
await request('verification-replay-denied', auth + '/email/verification/confirm', 400, { token: verificationToken });
const logged = await request('verified-password-login', auth + '/login', 200, { email: account.email, password: account.password }); assert.ok(logged.cookie);
const me = await request('real-session-me', auth + '/me', 200, null, logged.cookie); assert.equal(me.data.email, account.email);
await request('client-personal-files-real-session', '/client/files?page=1&pageSize=20', 200, null, logged.cookie);
before = new Set(messageFiles());
await request('request-password-reset', auth + '/password/reset/request', 202, { email: account.email });
const resetToken = await receive(before, 'reset');
await request('confirm-password-reset', auth + '/password/reset/confirm', 200, { token: resetToken, newPassword: account.newPassword });
await request('reset-replay-denied', auth + '/password/reset/confirm', 400, { token: resetToken, newPassword: account.password });
await request('old-session-revoked', auth + '/me', 401, null, logged.cookie);
await request('old-password-denied', auth + '/login', 401, { email: account.email, password: account.password });
const newLogin = await request('new-password-login', auth + '/login', 200, { email: account.email, password: account.newPassword });
await request('new-session-me', auth + '/me', 200, null, newLogin.cookie);
// Existing per-identity verification limit is exercised with a synthetic unknown account.
const limitedEmail = 'b5-rate-' + id + '@example.test';
for (let n = 0; n < 5; n++) await request('verification-limit-reserve-' + n, auth + '/email/verification/request', 202, { email: limitedEmail });
await request('verification-rate-limit-denied', auth + '/email/verification/request', 429, { email: limitedEmail });
await withTestDatabase(async client => {
  const { rows: members } = await client.query('SELECT id,status,email_verified_at FROM member_user WHERE email=$1', [account.email]);
  assert.equal(members.length, 1); assert.equal(members[0].status, 'active'); assert.ok(members[0].email_verified_at);
  const { rows } = await client.query("SELECT action,request_summary FROM audit_log WHERE module='client-auth' AND resource_id=$1", [members[0].id]);
  for (const action of ['registration_requested', 'email_verified', 'login', 'password_reset_completed']) assert.ok(rows.some(row => row.action === action), 'Missing existing auth audit action: ' + action);
  assert.ok(!JSON.stringify(rows).includes(verificationToken) && !JSON.stringify(rows).includes(resetToken), 'Raw tokens must not appear in audit');
  checks.push({ name: 'existing-account-state-and-audit-owner', pass: true, memberId: members[0].id });
  privateJson(resolve(directory, 'B5-auth-account.json'), { ...account, password: account.newPassword, memberId: members[0].id });
});
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
mkdirSync(resolve(root, '.artifacts/itrade-test'), { recursive: true });
writeFileSync(resolve(root, '.artifacts/itrade-test/B5-auth-http.json'), JSON.stringify({ status: 'PASS', sourceSha, actualLayer: 'local SMTP receipt + existing auth API + real session', publicDelivery: 'NOT_TESTED', sms: 'BLOCKED', checks }, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', checks: checks.length, sourceSha, registrationVerificationLogin: true, passwordReset: true, replayAndOldSessionDenied: true, publicDelivery: 'NOT_TESTED', sms: 'BLOCKED' }));
