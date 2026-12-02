// Test tooling only. Import is pure; explicit creation loads the original guarded local test environment.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export async function createB9TestHttp() {
  const { root, directory, loadTestState, privateJson, assertPrivatePath } = await import('./test-config.mjs');
  const { withTestDatabase } = await import('./test-database.mjs');
  const { readSyntheticCredentials } = await import('./test-seed.mjs');
  const { enterpriseAccountsPath } = await import('./enterprise-fixtures/main.mjs');
  const { buildFixture, provenance } = await import('./enterprise-fixtures/fixtures.mjs');
  const { owner, values } = loadTestState(), base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
  assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
  assert.equal(extra.projectId, base.projectId); assert.deepEqual(extra.provenance, provenance);
  const accounts = [...base.clients.slice(0, 3), ...extra.clients], fixture = buildFixture(base, extra);
  const cachePath = resolve(directory, 'B9-http-sessions.json'), invocation = 'b9_' + randomUUID().replaceAll('-', '');
  assertPrivatePath(cachePath);
  if (existsSync(cachePath)) { const info = lstatSync(cachePath); assert.ok(info.isFile() && (info.mode & 0o077) === 0); }
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : { instanceId: owner.instanceId, projectId: base.projectId, repository: root, cookies: {} };
  assert.equal(cache.instanceId, owner.instanceId); assert.equal(cache.projectId, base.projectId); assert.equal(cache.repository, root);
  const requests = []; let loginCount = 0, probeCount = 0, adminToken;
  async function request(name, path, expected, { method = 'GET', body, headers = {}, bytes = false } = {}) {
    assert.match(name, /^[A-Za-z0-9_-]{1,70}$/); const correlationId = invocation + '_' + name;
    assert.ok(!requests.some(row => row.correlationId === correlationId));
    await withTestDatabase(async () => {});
    const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
    const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { origin: values.WEB_URL, ...(multipart ? {} : { 'content-type': 'application/json' }), 'x-correlation-id': correlationId, ...headers },
      ...(body === undefined ? {} : { body: multipart ? body : JSON.stringify(body) }) });
    const row = { name, method, path: path.split('?')[0], correlationId, status: response.status, expected, pass: false }; requests.push(row);
    if (response.status === 429 && expected !== 429) throw new Error('ORIGINAL_RATE_LIMIT_' + (response.headers.get('retry-after') ?? 'UNKNOWN'));
    assert.ok((Array.isArray(expected) ? expected : [expected]).includes(response.status), name + ': HTTP ' + response.status);
    assert.equal(response.headers.get('x-correlation-id'), correlationId);
    const buffer = Buffer.from(await response.arrayBuffer()); assert.ok(buffer.length <= 2 ** 20);
    if (bytes && response.status < 400) { row.pass = true; return { buffer, response, correlationId }; }
    assert.match(response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/);
    const result = JSON.parse(buffer.toString('utf8'));
    if (response.status >= 400) {
      assert.equal(response.headers.get('content-disposition'), null);
      if (path.startsWith('/client/ai/knowledge/') || /^\/admin\/scoped-configs\/itrade\.(?:portal|communication)\.settings(?:\/resolved)?$/.test(path)) {
        // Original AuthExceptionFilter owns generic knowledge rejections. Its
        // exact safe envelope plus original CID header differs from plugin errors.
        assert.deepEqual(Object.keys(result).sort(), ['data', 'message', 'success']);
        assert.equal(result.success, false); assert.equal(result.data, null);
        const message = response.status === 401 ? 'Invalid credentials or authorization' : response.status === 403 ? 'Permission denied'
          : response.status === 409 ? 'Management state conflict' : response.status === 410 ? 'Resource expired' : response.status === 404 ? 'Resource not found'
            : response.status === 503 ? 'Service unavailable' : 'Invalid request';
        assert.equal(result.message, message);
      } else {
        assert.equal(result.data, null);
        if (!path.startsWith('/client/auth/') && !path.startsWith('/auth/')) assert.equal(result.error?.correlationId, correlationId);
        else assert.ok(result.error?.correlationId === correlationId || (result.success === false && typeof result.message === 'string'));
      }
    }
    if (path.startsWith('/client/plugins/ai-itrade/')) assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/);
    row.pass = true; return { data: result.data, response, correlationId };
  }
  async function login(index, force = false) {
    const account = accounts[index]; assert.ok(account);
    if (!force && cache.cookies[account.id]) {
      const probe = await request('session_' + index + '_' + (++probeCount), '/client/auth/me', [200, 401], { headers: { cookie: cache.cookies[account.id] } });
      if (probe.response.status === 200) { assert.equal(probe.data.id, account.id); return; }
      delete cache.cookies[account.id]; privateJson(cachePath, cache);
    }
    assert.ok(++loginCount <= 6);
    const result = await request('login_' + index + '_' + loginCount, '/client/auth/login', 200,
      { method: 'POST', body: { email: account.email, password: account.password } });
    const cookie = result.response.headers.getSetCookie().find(value => value.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
    assert.ok(cookie && /^ai_itrade_test_client_session=[A-Za-z0-9_.-]+$/.test(cookie));
    cache.cookies[account.id] = cookie; privateJson(cachePath, cache);
  }
  async function client(index, name, path, expected, options = {}) {
    const cookie = cache.cookies[accounts[index].id]; assert.ok(cookie);
    return request(name, path, expected, { ...options, headers: { cookie, ...options.headers } });
  }
  async function admin(name, path, expected, options = {}) {
    if (!adminToken) {
      const account = base.admins[0], result = await request('admin_login', '/auth/login', 200,
        { method: 'POST', body: { username: account.username, password: account.password } });
      adminToken = result.data.accessToken; assert.ok(adminToken);
    }
    return request(name, path, expected, { ...options, headers: { authorization: 'Bearer ' + adminToken, ...options.headers } });
  }
  return { root, directory, owner, projectId: base.projectId, fixture, requests, invocation, login, client, admin, anonymous: request,
    setActorStatus: (index, target, name) => {
      assert.ok(accounts[index] && ['disabled', 'active'].includes(target));
      return admin(name, '/admin/clients/status', 200, { method: 'PATCH', body: {
        memberId: accounts[index].id, target, currentPassword: base.admins[0].password } });
    },
    sql: (statement, parameters = []) => withTestDatabase(db => db.query(statement, parameters)),
    actor: index => ({ id: accounts[index].id, username: accounts[index].username }),
    persist: (name, data) => privateJson(resolve(directory, name), { instanceId: owner.instanceId, projectId: base.projectId, ...data }) };
}
