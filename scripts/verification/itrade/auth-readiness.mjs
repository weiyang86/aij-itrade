import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';

// Read-only readiness audit. PASS means the audit is reproducible, not that authentication channels passed.
const baselineSha = '4868dcfe4967fb7f331b2ec255bce0de6fc180b4';
const sources = ['client-auth-notification.adapter.ts', 'client-auth.controller.ts', 'client-auth.service.ts', 'dto.ts'].map(name => 'apps/api/src/client-auth/' + name);
const sourceHashes = Object.fromEntries(sources.map(file => {
  const bytes = readFileSync(resolve(root, file));
  const old = execFileSync('git', ['show', baselineSha + ':' + file], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  assert.ok(bytes.equals(old), 'Prior HTTP evidence requires unchanged authentication source: ' + file);
  return [file, createHash('sha256').update(bytes).digest('hex')];
}));
const { values, owner } = loadTestState();
const mode = values.CLIENT_AUTH_NOTIFICATION_ADAPTER || 'disabled';
assert.equal(mode, 'disabled', 'Readiness changed; investigate without enabling a memory delivery adapter');
const oldReport = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B3-auth-audit-http.json')));
assert.equal(oldReport.status, 'PASS');
const reused = [['registration-accepted-pending', 202], ['verification-request-accepted-is-not-delivery', 202], ['pending-account-cannot-login', 401], ['phone-is-not-an-authenticated-identity', 400]].map(([id, status]) => {
  const item = oldReport.results.find(item => item.id === id); assert.equal(item?.status, status); assert.equal(item.pass, true);
  return { id, status, reusedFromB3: true };
});
const pending = JSON.parse(readFileSync(resolve(root, '.local-data/ai-itrade/test/b3-pending-account.json')));
assert.equal(pending.instanceId, owner.instanceId);
const observed = await withTestDatabase(async (db, identity) => {
  const { rows } = await db.query(`SELECT m.status, m.email_verified_at IS NOT NULL AS verified,
    (SELECT count(*)::int FROM client_auth_one_time_token WHERE member_id=m.id) AS tokens,
    (SELECT count(*)::int FROM client_auth_session WHERE member_id=m.id) AS sessions,
    (SELECT count(*)::int FROM ai_itrade_member_home WHERE member_id=m.id) AS homes
    FROM member_user m WHERE m.email=$1 AND m.deleted_at IS NULL`, [pending.email]);
  assert.equal(rows.length, 1); const row = rows[0];
  assert.deepEqual(row, { status: 'pending_verification', verified: false, tokens: 0, sessions: 0, homes: 0 });
  return { identity, pendingAccount: row };
});
const report = { auditStatus: 'COMPLETE', authenticationAcceptance: 'BLOCKED', at: new Date().toISOString(), sourceHashes,
  notificationMode: mode, realTransport: 'not-implemented-in-current-client-auth-adapter', phoneBackend: 'no-trusted-binding-or-SMS-verification-contract',
  reusedEvidence: reused, ...observed, readOnly: true, outboundRequests: 0, credentialValuesDisclosed: 0,
  prerequisites: ['project-authorized real delivery transport and test recipient contract', 'trusted phone verification/binding implementation', 'real registration and token lifecycle acceptance'],
  parent112Done: false, downstream113Unlocked: false };
writeFileSync(resolve(root, '.artifacts/itrade-test/B4-auth-readiness.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ auditStatus: report.auditStatus, authenticationAcceptance: report.authenticationAcceptance, notificationMode: mode, pendingAccount: observed.pendingAccount, sourceFilesUnchanged: sources.length, outboundRequests: 0 }));
