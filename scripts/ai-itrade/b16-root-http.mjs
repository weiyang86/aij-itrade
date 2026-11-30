// Root-owned live adapter. Import is pure; credentials stay inside the closure.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withTestDatabase } from './test-database.mjs';
import { root, directory, privateJson, loadTestState } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
import { enterpriseAccountsPath } from './enterprise-fixtures/main.mjs';

export async function createB16RootHttp() {
  const { owner, values } = loadTestState(), base = readSyntheticCredentials();
  const actors = JSON.parse(readFileSync(resolve(directory, 'B16-actors.json'), 'utf8'));
  assert.equal(actors.instanceId, owner.instanceId); assert.equal(actors.repository, root); assert.equal(actors.projectId, base.projectId);
  const additional = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
  assert.equal(additional.instanceId, owner.instanceId);
  const clients = { marketingReviewer: base.clients[0], knowledgeReviewer: base.clients[1],
    applicant: base.clients[1], author: base.clients[0], outsider: additional.clients[1] };
  const cachePath = resolve(directory, 'B16-http-sessions.json');
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {
    instanceId: owner.instanceId, repository: root, projectId: base.projectId, sessions: {},
  };
  assert.equal(cache.instanceId, owner.instanceId); assert.equal(cache.repository, root); assert.equal(cache.projectId, base.projectId);
  const calls = [], binding = { instanceId: owner.instanceId, repository: root, projectId: base.projectId, namespace: actors.namespace };
  const invocation = 'b16_' + randomUUID().replaceAll('-', ''), logins = new Map(), checked = new Set();
  async function assertOwnership() { await withTestDatabase(async () => {}); return { ...binding }; }
  async function raw({ name, method = 'GET', path, body }, credential = {}) {
    assert.match(name, /^[A-Za-z0-9_-]{1,80}$/); assert.match(path, /^\/(?!\/)/);
    await assertOwnership();
    const correlationId = invocation + '_' + name;
    assert.ok(!calls.some(c => c.correlationId === correlationId), 'Unique actual request name');
    const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...credential },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text(); assert.ok(text.length <= 2 ** 20); assert.equal(response.headers.get('x-correlation-id'), correlationId);
    const envelope = JSON.parse(text);
    const headers = Object.fromEntries([...response.headers].filter(([k]) => !/cookie|authorization|csrf/i.test(k)));
    calls.push({ name, method, path: path.split('?')[0], status: response.status, correlationId });
    // Login responses are consumed privately and never returned in the evidence list.
    return { status: response.status, headers, envelope, correlationId, privateResponse: response };
  }
  async function credentials(actor) {
    if (actor === 'anonymous') return {};
    assert.match(actor, /^(admins|clients)\.[A-Za-z]+$/);
    const [kind, key] = actor.split('.'), account = kind === 'admins'
      ? key === 'baseSupervisor' ? base.admins[0] : actors.admins[key] : clients[key]; assert.ok(account);
    const cacheKey = kind + ':' + account.id, session = cache.sessions[cacheKey];
    if (!checked.has(cacheKey) && session) {
      const probe = await raw({ name: 'probe_' + key + '_' + kind, path: kind === 'admins' ? '/auth/me' : '/client/auth/me' }, session);
      if (probe.status !== 200) { assert.equal(probe.status, 401); delete cache.sessions[cacheKey]; }
    }
    checked.add(cacheKey);
    if (!cache.sessions[cacheKey]) {
      const count = (logins.get(cacheKey) || 0) + 1; assert.ok(count <= 1, 'No login retry loop'); logins.set(cacheKey, count);
      const result = await raw({ name: 'login_' + key + '_' + kind, method: 'POST', path: kind === 'admins' ? '/auth/login' : '/client/auth/login',
        body: kind === 'admins' ? { username: account.username, password: account.password } : { email: account.email, password: account.password } });
      assert.equal(result.status, 200, 'Original login failed; do not clear rate limits');
      if (kind === 'admins') {
        assert.equal(typeof result.envelope.data?.accessToken, 'string');
        cache.sessions[cacheKey] = { authorization: 'Bearer ' + result.envelope.data.accessToken };
      } else {
        const cookie = result.privateResponse.headers.getSetCookie().find(v => v.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
        assert.ok(cookie); cache.sessions[cacheKey] = { cookie };
      }
      privateJson(cachePath, cache);
    }
    return cache.sessions[cacheKey];
  }
  async function http(input) {
    const result = await raw(input, await credentials(input.actor));
    return { status: result.status, headers: result.headers, envelope: result.envelope, correlationId: result.correlationId };
  }
  const fixture = { ...binding, enterprises: actors.enterprises,
    admins: { ...Object.fromEntries(Object.entries(actors.admins).map(([k, v]) => [k, { id: v.id }])), baseSupervisor: { id: base.admins[0].id } },
    clients: Object.fromEntries(Object.entries(clients).map(([k, v]) => [k, { id: v.id }])), marketing: {}, knowledge: {},
  };
  return { binding, fixture, calls, http, assertOwnership, sql: (statement, parameters = []) => withTestDatabase(db => db.query(statement, parameters)),
    correlationId: name => invocation + '_' + name,
    persist: (name, data) => privateJson(resolve(directory, name), { ...binding, ...data }) };
}
