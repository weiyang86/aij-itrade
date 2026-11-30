import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import { main } from './main.mjs';
import { assertPublicFixture, executeHttpMatrix } from './http-matrix.mjs';
import { adminRequest, page, responseContract } from './assertions.mjs';
import { parseRoots } from './contract.mjs';

const binding = { instanceId: 'test-instance', repository: '/test-only', projectId: 'project-b16', namespace: 'namespace-b16' };
const fixture = { ...binding, enterprises: { a: { id: 'enterprise-a', workspaceId: 'workspace-a' }, b: { id: 'enterprise-b', workspaceId: 'workspace-b' } } };
function response(status, envelope, cid = 'b16_safe_cid') {
  return { status, envelope, correlationId: cid, headers: { 'x-correlation-id': cid,
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store',
    ...(envelope?.error?.code ? { 'x-aij-error-code': envelope.error.code } : {}) } };
}
test('plan and invalid invocations perform no HTTP and never load a private adapter', async () => {
  const old = globalThis.fetch; let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw new Error('must not fetch'); };
  try {
    const result = await main([]); assert.equal(result.status, 'NOT_RUN'); assert.equal(result.nativeUi.status, 'NOT_RUN');
    assert.ok(result.ownerScenarios.every(v => v.status === 'NOT_RUN'));
    assert.deepEqual(await main(['--plan']), result);
    for (const args of [['--execute'], ['--adapter', '/private/never-read'], ['--execute', '--adapter', 'relative.mjs'], ['--plan', '--execute']]) await assert.rejects(main(args));
    assert.equal(fetched, 0);
  } finally { globalThis.fetch = old; }
});

test('explicit execute calls ownership before root private context loader', async () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'b16-safety-'));
  try {
    const adapter = resolve(directory, 'guard.mjs');
    writeFileSync(adapter, 'export async function assertOwnership(){throw new Error("TEST_TARGET_REJECTED")} export async function loadContext(){throw new Error("PRIVATE_LOADER_WAS_REACHED")}');
    await assert.rejects(main(['--execute', '--adapter', adapter]), /TEST_TARGET_REJECTED/);
  } finally { rmSync(directory, { recursive: true }); }
});

test('root fixture excludes credentials and exact target binding is rechecked before any HTTP', async () => {
  assertPublicFixture(fixture);
  for (const privateKey of ['password', 'accessToken', 'cookie', 'sessionId', 'authorization']) assert.throws(() => assertPublicFixture({ ...fixture, admins: { requester: { id: 'a', [privateKey]: 'PRIVATE' } } }));
  let called = 0;
  await assert.rejects(executeHttpMatrix({ evidenceMode: 'SIMULATED_HTTP', fixture, assertOwnership: async () => ({ ...binding, projectId: 'wrong' }), http: async () => { called++; } }), /B16_TARGET_BINDING_projectId/);
  assert.equal(called, 0);
});

test('missing real actors and refs are incomplete; no fabricated successful grants/decisions', async () => {
  let calls = 0;
  const result = await executeHttpMatrix({ fixture, evidenceMode: 'SIMULATED_HTTP', assertOwnership: async () => binding,
    http: async () => { calls++; assert.fail('missing actors cannot issue requests'); } });
  assert.equal(result.status, 'INCOMPLETE'); assert.equal(result.evidenceMode, 'SIMULATED_HTTP'); assert.equal(calls, 0);
  const core = ['admin-core', 'client-marketing', 'client-knowledge'];
  assert.ok(result.checks.filter(v => core.includes(v.id)).every(v => v.status === 'BLOCKED'));
  assert.ok(result.checks.filter(v => !core.includes(v.id)).every(v => v.status === 'NOT_RUN'));
});

test('original rate limiting blocks once with no retry or rate-limit mutation', async () => {
  let calls = 0;
  const admins = Object.fromEntries(['requester', 'reviewer', 'target', 'outsider'].map(id => [id, { id }]));
  const result = await executeHttpMatrix({ fixture: { ...fixture, admins }, evidenceMode: 'SIMULATED_HTTP', assertOwnership: async () => binding,
    http: async () => { calls++; return { status: 429 }; } });
  assert.equal(calls, 1); assert.equal(result.requests.length, 1);
  assert.equal(result.checks[0].status, 'BLOCKED'); assert.equal(result.checks[0].reason, 'B16_ORIGINAL_RATE_LIMIT_NO_RETRY');
});

test('missing endpoint, original owner or valid session is blocked with a concrete request', async () => {
  const admins = Object.fromEntries(['requester', 'reviewer', 'target', 'outsider'].map(id => [id, { id }]));
  for (const [status, code] of [[503, 'B16_ORIGINAL_OWNER_UNAVAILABLE'], [401, 'B16_ORIGINAL_SESSION_UNAVAILABLE']]) {
    const result = await executeHttpMatrix({ fixture: { ...fixture, admins }, evidenceMode: 'SIMULATED_HTTP', assertOwnership: async () => binding,
      http: async () => ({ status }) });
    assert.equal(result.checks[0].status, 'BLOCKED'); assert.equal(result.checks[0].reason, code);
    assert.equal(result.checks[0].atRequest, 'admin_before_ledger404');
  }
  const result = await executeHttpMatrix({ fixture: { ...fixture, admins }, evidenceMode: 'SIMULATED_HTTP', assertOwnership: async () => binding,
    http: async ({ name }) => name === 'admin_before_ledger404'
      ? response(404, { success: false, data: null, message: 'PLUGIN_DISABLED', error: { code: 'PLUGIN_DISABLED', message: 'PLUGIN_DISABLED', correlationId: 'b16_safe_cid' } }) : { status: 404 } });
  assert.equal(result.checks[0].status, 'BLOCKED'); assert.equal(result.checks[0].reason, 'B16_ENDPOINT_OR_SCOPED_FIXTURE_UNAVAILABLE');
  assert.equal(result.checks[0].atRequest, 'admin_before_grant_1');
});

test('HTTP oracle rejects mismatched status, CID, privacy and bare/double success values', () => {
  const value = { success: true, data: { items: [], total: 0, page: 1, pageSize: 20 }, message: 'ok' };
  assert.deepEqual(responseContract(response(200, value), 200, new Set()), value.data);
  assert.throws(() => responseContract(response(200, value), 201, new Set()));
  const cids = new Set(); responseContract(response(200, value), 200, cids);
  assert.throws(() => responseContract(response(200, value), 200, cids));
  for (const patch of [{ 'x-correlation-id': 'wrong' }, { 'cache-control': 'public, max-age=60' }, { 'content-type': 'text/html' }]) {
    const result = response(200, value); Object.assign(result.headers, patch); assert.throws(() => responseContract(result, 200, new Set()));
  }
  for (const body of [[], value.data, { success: false, data: null, message: 'denied' }]) assert.throws(() => responseContract(response(200, body), 200, new Set()));
  assert.throws(() => page(value, 1)); assert.throws(() => page([], 1));
});

test('plugin refusal and original generic grant refusal preserve their distinct existing owners', () => {
  const plugin = { success: false, data: null, message: 'ACCESS_DENIED', error: { code: 'ACCESS_DENIED', message: 'ACCESS_DENIED', correlationId: 'b16_safe_cid' } };
  assert.equal(responseContract(response(403, plugin), 403, new Set()), null);
  assert.throws(() => responseContract(response(403, { ...plugin, data: {} }), 403, new Set()));
  assert.throws(() => responseContract(response(403, { ...plugin, stack: 'private' }), 403, new Set()));
  assert.throws(() => responseContract(response(403, { ...plugin, error: { correlationId: 'wrong' } }), 403, new Set()));
  const original = response(403, { success: false, data: null, message: 'Permission denied' }); original.headers['cache-control'] = 'no-store';
  assert.equal(responseContract(original, 403, new Set(), 'original'), null);
  assert.throws(() => responseContract(original, 403, new Set(), 'plugin'));
});

test('Admin wire oracle fails closed on private fields, inconsistent state and unsafe dates', () => {
  const row = { id: 'request', enterpriseId: 'enterprise', workspaceId: 'workspace', applicant: { sysUserId: 'a', displayName: '申请人' },
    target: { sysUserId: 't', displayName: '目标' }, requestedMode: 'read', reason: 'reason', state: 'pending', revision: 1,
    createdAt: '2026-11-30T12:00:00.000Z', expiresAt: '2026-11-30T12:15:00.000Z', decision: null };
  assert.equal(adminRequest(row), row);
  for (const patch of [{ applicantSessionId: 'private' }, { revision: 2 }, { createdAt: 'yesterday' }, { requestedMode: 'manage' }, { state: 'approved' }]) assert.throws(() => adminRequest({ ...row, ...patch }));
});

test('source roots are explicit and repeated/unknown flags are rejected', () => {
  assert.deepEqual(parseRoots(['--source-root', '/source']), { sourceRoot: '/source' });
  for (const args of [['--env', '/private'], ['--source-root'], ['--source-root', '/a', '--source-root', '/b']]) assert.throws(() => parseRoots(args));
});
