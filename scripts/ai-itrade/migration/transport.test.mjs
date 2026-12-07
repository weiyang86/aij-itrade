import assert from 'node:assert/strict';
import test from 'node:test';
import { chmod, mkdtemp, readFile, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { allowedRoute, createClient, validateProfile } from './http.mjs';
import { lockedJournal, privateJsonWrite, privateRead, privateWrite } from './private-io.mjs';

async function temporary(run) {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'itrade-migration-'));
  try { return await run(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
test('private outputs refuse overwrites, public secrets, symlinks and concurrent journals', () => temporary(async dir => {
  const path = join(dir, 'key'); await privateWrite(path, Buffer.alloc(32, 1));
  await assert.rejects(privateWrite(path, 'replace'), { code: 'EEXIST' });
  await chmod(path, 0o644); await assert.rejects(privateRead(path), /PRIVATE_FILE/); await chmod(path, 0o600);
  const link = join(dir, 'link'); await symlink(path, link); await assert.rejects(privateRead(link), /SYMLINK/);
  const journalPath = join(dir, 'journal.json');
  await lockedJournal(journalPath, async journal => {
    assert.equal(await journal.read(), null); await journal.write({ status: 'INFLIGHT' });
    await assert.rejects(lockedJournal(journalPath, () => {}), /LOCKED/);
    await journal.write({ status: 'UNKNOWN' });
  });
  await lockedJournal(journalPath, async journal => assert.deepEqual(await journal.read(), { status: 'UNKNOWN' }));
  assert.match(await readFile(journalPath, 'utf8'), /UNKNOWN/);
}));
test('transport refuses credential-bearing/insecure remote URLs and all execution/admin routes', () => {
  const p = { apiBaseUrl: 'https://example.test/api', webOrigin: 'https://example.test', environment: 'preview', enterpriseId: 'target', credentialsFile: 'credentials.json' };
  assert.equal(validateProfile(p), p);
  for (const apiBaseUrl of ['http://example.test/api', 'https://user:secret@example.test/api', 'https://example.test/api?q=1']) assert.throws(() => validateProfile({ ...p, apiBaseUrl }));
  for (const [method, path] of [['POST', '/client/plugins/ai-itrade/marketing-plan-generation'], ['POST', '/client/plugins/ai-itrade/campaigns'], ['DELETE', '/client/files/123'], ['GET', '//evil.test/x'], ['GET', '/client/plugins/ai-itrade/%2e%2e/admin'], ['PATCH', '/admin/clients/status']]) assert.throws(() => allowedRoute(method, path));
  allowedRoute('POST', '/client/plugins/ai-itrade/trade-documents');
});
test('session transport never follows redirects, leaks response bodies, retries writes or accepts a changed actor', () => temporary(async dir => {
  await privateJsonWrite(join(dir, 'credentials.json'), { email: 'synthetic@example.test', password: 'synthetic-test-only' });
  const profile = { apiBaseUrl: 'http://127.0.0.1:4776/api', webOrigin: 'http://127.0.0.1:4775', environment: 'test', enterpriseId: 'target', credentialsFile: 'credentials.json', expectedActorId: 'actor', requestIntervalMs: 0 };
  await privateJsonWrite(join(dir, 'profile.json'), profile);
  const calls = [], logs = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options }); assert.equal(options.redirect, 'error');
    assert.equal(options.headers.origin, profile.webOrigin);
    const path = new URL(url).pathname;
    if (path.endsWith('/login')) return new Response(JSON.stringify({ success: true, data: { id: 'actor' } }), { headers: { 'set-cookie': 'project_client_session=private-cookie; HttpOnly' } });
    assert.equal(options.headers.cookie, 'project_client_session=private-cookie');
    if (path.endsWith('/me')) return new Response(JSON.stringify({ success: true, data: { id: 'actor' } }));
    if (path.endsWith('/enterprise-context')) return new Response(JSON.stringify({ success: true, data: { enterprise: { id: 'target', workspaceId: 'workspace', synthetic: true, rights: { view: true, operate: true, export: true } }, host: { identity: { id: 'actor' } } } }));
    if (path.endsWith('/malformed')) return new Response('PRIVATE_RESPONSE_FRAGMENT');
    return new Response(JSON.stringify({ error: { code: 'PERMISSION_DENIED' }, message: 'private server diagnostic' }), { status: 403 });
  };
  const { client, readContext } = await createClient(join(dir, 'profile.json'), { fetchImpl, onRequest: row => logs.push(row) });
  assert.equal((await readContext()).enterprise.synthetic, true);
  await assert.rejects(client.json('POST', '/client/plugins/ai-itrade/trade-documents', {}), error => error.status === 403 && error.message === 'PERMISSION_DENIED');
  await assert.rejects(client.json('GET', '/client/plugins/ai-itrade/marketing-tasks/malformed'), error => error.message === 'MIGRATION_RESPONSE_ENVELOPE');
  assert.equal(calls.filter(x => x.options.method === 'POST').length, 2);
  assert.ok(!JSON.stringify(logs).includes('cookie') && !JSON.stringify(logs).includes('synthetic@example.test'));
  const count = calls.length; await assert.rejects(client.json('POST', '/client/plugins/ai-itrade/campaigns', {}), /REFUSED/); assert.equal(calls.length, count);
  await privateJsonWrite(join(dir, 'profile.json'), { ...profile, expectedActorId: 'different' }, { replace: true });
  const changed = await createClient(join(dir, 'profile.json'), { fetchImpl }); await assert.rejects(changed.readContext(), /ACTOR_MISMATCH/);
}));
