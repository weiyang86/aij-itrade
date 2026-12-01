import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { constants, openSync, closeSync, fstatSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';

/** Root execution only: no automatic discovery, login, env file or credential-seed loading. */
export function readPrivateJson(path) {
  assert.ok(isAbsolute(path), 'B21_ABSOLUTE_PRIVATE_PATH_REQUIRED');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const st = fstatSync(fd);
    assert.ok(st.isFile() && (st.mode & 0o077) === 0 && st.size <= 1024 * 1024, 'B21_PRIVATE_FILE_REQUIRED');
    if (process.getuid) assert.equal(st.uid, process.getuid(), 'B21_PRIVATE_FILE_OWNER');
    return JSON.parse(readFileSync(fd, 'utf8'));
  } finally { closeSync(fd); }
}

/** Existing session material is supplied by root. Evidence never contains headers, bodies or URL queries. */
export function createSessionTransport({ apiUrl, webOrigin, clients = {}, admins = {}, fetchImpl = globalThis.fetch }) {
  const base = new URL(apiUrl), origin = new URL(webOrigin);
  for (const url of [base, origin]) {
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol), 'B21_LOCAL_TARGET_REQUIRED');
    assert.equal(url.username + url.password + url.search + url.hash, '', 'B21_TARGET_HAS_PRIVATE_COMPONENT');
  }
  assert.equal(origin.pathname, '/', 'B21_WEB_ORIGIN_REQUIRED');
  const requests = [], invocation = 'b21_' + randomUUID().replaceAll('-', '');
  let sequence = 0;
  async function request(actor, name, path, expected = 200, options = {}) {
    assert.match(name, /^[A-Za-z0-9_-]{1,70}$/);
    assert.ok(path.startsWith('/') && !path.startsWith('//') && !path.includes('\\'), 'B21_RELATIVE_API_PATH_REQUIRED');
    const method = options.method ?? 'GET';
    // There is intentionally no paid-call switch. This module cannot submit or refresh a model request.
    const deniedEdit = method === 'PATCH' && options.allowDeniedEdit === true
      && /^\/client\/plugins\/ai-itrade\/(?:marketing-generation\/[^/]+\/requests|marketing-tasks\/[^/]+\/plan-generations)\/[^/?]+\/result$/.test(path)
      && (Array.isArray(expected) ? expected : [expected]).every(v => [401, 403, 404].includes(v));
    assert.ok(method === 'GET' || deniedEdit, 'B21_NO_GENERATION_OR_MUTATION_CALLS');
    const extra = options.headers ?? {};
    assert.ok(Object.keys(extra).every(k => k.toLowerCase() === 'x-aij-workspace-id'), 'B21_ONLY_ORIGINAL_WORKSPACE_HEADER');
    const session = actor === null ? {} : actor.type === 'admin' ? admins[actor.id] : clients[actor.id];
    assert.ok(session && typeof session === 'object', 'B21_EXISTING_SESSION_REQUIRED');
    const headers = { origin: origin.origin, 'content-type': 'application/json', ...extra };
    for (const key of ['cookie', 'authorization']) {
      if (session[key] !== undefined) {
        assert.equal(typeof session[key], 'string'); assert.ok(!/[\r\n]/.test(session[key]), 'B21_INVALID_SESSION_HEADER');
        headers[key] = session[key];
      }
    }
    if (actor !== null) assert.ok(headers.cookie || headers.authorization, 'B21_EMPTY_SESSION');
    const correlationId = invocation + '_' + (++sequence); headers['x-correlation-id'] = correlationId;
    const url = new URL(base.href.replace(/\/$/, '') + path);
    assert.equal(url.origin, base.origin);
    const row = { name, method, path: url.pathname, correlationId, expected, status: null, pass: false };
    requests.push(row);
    const response = await fetchImpl(url, { method, redirect: 'error', signal: AbortSignal.timeout(30000), headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }) });
    row.status = response.status;
    assert.ok((Array.isArray(expected) ? expected : [expected]).includes(response.status), 'B21_UNEXPECTED_HTTP_STATUS ' + response.status + ' ' + url.pathname + ' expected ' + expected);
    assert.equal(response.headers.get('x-correlation-id'), correlationId, 'B21_CORRELATION_MISSING');
    if (/\/(?:client|admin)\/plugins\/ai-itrade\//.test(path)) {
      assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/i);
    }
    if (/\/client\/ai\/knowledge\//.test(path)) {
      // Original generic Workspace guard rejection uses no-store; it still forbids every cache.
      // Dedicated citation middleware and business routes keep their original private,no-store.
      assert.match(response.headers.get('cache-control') ?? '', /no-store/i);
    }
    const reader = response.body?.getReader(), chunks = []; let size = 0;
    if (reader) {
      try {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          size += value.length; assert.ok(size <= 1024 * 1024, 'B21_RESPONSE_TOO_LARGE'); chunks.push(Buffer.from(value));
        }
      } catch (error) { await reader.cancel(); throw error; }
    }
    const buffer = Buffer.concat(chunks);
    if (options.bytes && response.status < 400) { row.pass = true; return { buffer, response, correlationId }; }
    assert.match(response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/i, 'B21_JSON_REQUIRED');
    const envelope = JSON.parse(buffer.toString('utf8'));
    if (response.status >= 400) {
      assert.equal(envelope.success, false); assert.equal(envelope.data, null);
      assert.equal(response.headers.get('content-disposition'), null, 'B21_DENIAL_MUST_NOT_DOWNLOAD');
    } else { assert.equal(envelope.success, true); assert.ok(Object.hasOwn(envelope, 'data')); }
    row.pass = true; return { data: envelope.data, response, correlationId };
  }
  return {
    requests, invocation,
    client: (id, name, path, expected, options) => request({ type: 'client', id }, name, path, expected, options),
    admin: (id, name, path, expected, options) => request({ type: 'admin', id }, name, path, expected, options),
    anonymous: (name, path, expected, options) => request(null, name, path, expected, options),
  };
}
