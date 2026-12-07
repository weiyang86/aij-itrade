import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { digest } from './format.mjs';
import { privateJsonRead } from './private-io.mjs';

const base = '/client/plugins/ai-itrade/';
const creates = new Set(['marketing-tasks', 'trade-documents', 'enterprise-knowledge/documents', 'industry-catalog/batches']);
const readRoots = ['enterprises', 'enterprise-context', 'marketing-tasks', 'trade-documents', 'enterprise-knowledge/documents', 'industry-catalog', 'campaigns', 'leads', 'marketing-plan', 'marketing-plan-generation', 'marketing-generation', 'trade-recognition', 'trade-analysis', 'trade-reports', 'analysis-decisions'];
export function allowedRoute(method, path) {
  assert.ok(typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !/[\\#\r\n]/.test(path), 'MIGRATION_ROUTE_REFUSED');
  const url = new URL(path, 'https://migration.invalid');
  assert.equal(url.origin, 'https://migration.invalid');
  const route = decodeURIComponent(url.pathname);
  assert.ok(!route.includes('..') && !/%/.test(route), 'MIGRATION_ROUTE_REFUSED');
  if (method === 'GET' && (route === '/client/auth/me' || route === '/client/files' || /^\/client\/files\/[A-Za-z0-9_-]+$/.test(route))) return;
  assert.ok(route.startsWith(base), 'MIGRATION_ROUTE_REFUSED');
  const local = route.slice(base.length);
  if (method === 'GET') assert.ok(readRoots.some(root => local === root || local.startsWith(root + '/')), 'MIGRATION_ROUTE_REFUSED');
  else if (method === 'POST') assert.ok(creates.has(local), 'MIGRATION_WRITE_ROUTE_REFUSED');
  else assert.ok(method === 'PATCH' && /^enterprise-knowledge\/documents\/[A-Za-z0-9_-]+$/.test(local), 'MIGRATION_WRITE_ROUTE_REFUSED');
}
export function validateProfile(profile) {
  assert.ok(profile && typeof profile === 'object' && Object.keys(profile).every(k => ['apiBaseUrl', 'webOrigin', 'environment', 'enterpriseId', 'credentialsFile', 'expectedActorId', 'requestIntervalMs'].includes(k)), 'MIGRATION_PROFILE_FIELDS');
  const api = new URL(profile.apiBaseUrl), web = new URL(profile.webOrigin);
  assert.ok(api.pathname === '/api' && !api.search && !api.hash && !api.username && !api.password && api.href === profile.apiBaseUrl, 'MIGRATION_API_URL');
  assert.ok(api.protocol === 'https:' || api.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname), 'MIGRATION_TLS_REQUIRED');
  assert.ok(web.origin === profile.webOrigin && web.hostname === api.hostname && web.protocol === api.protocol, 'MIGRATION_WEB_ORIGIN');
  assert.ok(['test', 'preview', 'production'].includes(profile.environment), 'MIGRATION_ENVIRONMENT');
  assert.match(profile.enterpriseId, /^[A-Za-z0-9_.:-]{1,128}$/);
  assert.ok(typeof profile.credentialsFile === 'string' && profile.credentialsFile.length > 0, 'MIGRATION_CREDENTIALS_PATH');
  if (profile.expectedActorId !== undefined) assert.match(profile.expectedActorId, /^[A-Za-z0-9_.:-]{1,128}$/);
  assert.ok(profile.requestIntervalMs === undefined || Number.isInteger(profile.requestIntervalMs) && profile.requestIntervalMs >= 0 && profile.requestIntervalMs <= 60000, 'MIGRATION_PACING');
  return profile;
}
async function boundedBody(response, limit) {
  assert.ok(Number(response.headers.get('content-length') ?? 0) <= limit, 'MIGRATION_RESPONSE_LIMIT');
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length; assert.ok(size <= limit, 'MIGRATION_RESPONSE_LIMIT'); chunks.push(value);
    }
  } catch (error) { await reader.cancel(); throw error; }
  return Buffer.concat(chunks);
}
export async function createClient(profilePath, { fetchImpl = fetch, onRequest = () => {} } = {}) {
  const profile = validateProfile(await privateJsonRead(profilePath));
  const credentials = await privateJsonRead(resolve(dirname(profilePath), profile.credentialsFile));
  assert.deepEqual(Object.keys(credentials).sort(), ['email', 'password']);
  assert.ok(typeof credentials.email === 'string' && typeof credentials.password === 'string' && credentials.password.length > 0, 'MIGRATION_CREDENTIALS_INVALID');
  let cookie = '', last = 0;
  async function request(method, path, body, { login = false, upload = false, bytes = false } = {}) {
    if (!login && !upload) allowedRoute(method, path);
    if (login) assert.ok(method === 'POST' && path === '/client/auth/login');
    if (upload) assert.ok(method === 'POST' && path === '/client/files');
    const delay = (profile.requestIntervalMs ?? 1100) - (Date.now() - last);
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    last = Date.now(); const correlationId = 'migration_' + randomUUID().replaceAll('-', '');
    const response = await fetchImpl(profile.apiBaseUrl + path, { method, redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { origin: profile.webOrigin, 'x-correlation-id': correlationId, ...(cookie ? { cookie } : {}), ...(upload ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: upload ? body : JSON.stringify(body) }) });
    onRequest({ method, path: path.split('?')[0], status: response.status, correlationId });
    const buffer = await boundedBody(response, 16 * 1024 * 1024);
    if (!response.ok) {
      let code = 'HTTP_' + response.status;
      try { const parsed = JSON.parse(buffer.toString()); if (/^[A-Z][A-Z0-9_.-]{1,100}$/.test(parsed.error?.code)) code = parsed.error.code; } catch { /* Body is never copied to error logs. */ }
      const error = new Error(code); error.status = response.status; error.code = code; error.endpoint = path.split('?')[0]; throw error;
    }
    if (login) {
      const cookies = response.headers.getSetCookie().filter(value => /^[A-Za-z0-9_]*client_session=/.test(value));
      assert.equal(cookies.length, 1, 'MIGRATION_SESSION_MISSING'); cookie = cookies[0].split(';')[0];
    }
    if (bytes) {
      const disposition = response.headers.get('content-disposition') ?? '';
      const name = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const plain = disposition.match(/filename="([^"]+)"/)?.[1];
      const originalName = name ? decodeURIComponent(name) : plain;
      assert.ok(originalName && basename(originalName) === originalName, 'MIGRATION_DOWNLOAD_NAME');
      return { data: buffer.toString('base64'), size: buffer.length, sha256: digest(buffer), mimeType: (response.headers.get('content-type') ?? '').split(';')[0], originalName };
    }
    let result;
    try { result = JSON.parse(buffer.toString('utf8')); }
    catch { throw new Error('MIGRATION_RESPONSE_ENVELOPE'); }
    assert.ok(result.success === true && Object.hasOwn(result, 'data'), 'MIGRATION_RESPONSE_ENVELOPE');
    return result.data;
  }
  await request('POST', '/client/auth/login', credentials, { login: true });
  async function readContext() {
    const me = await request('GET', '/client/auth/me');
    if (profile.expectedActorId) assert.equal(me.id, profile.expectedActorId, 'MIGRATION_ACTOR_MISMATCH');
    const context = await request('GET', base + 'enterprise-context?enterpriseId=' + encodeURIComponent(profile.enterpriseId));
    assert.equal(context.enterprise.id, profile.enterpriseId, 'MIGRATION_TARGET_MISMATCH');
    assert.equal(context.host.identity.id, me.id, 'MIGRATION_ACTOR_MISMATCH');
    return { actorId: me.id, enterprise: context.enterprise, apiOrigin: new URL(profile.apiBaseUrl).origin, environment: profile.environment };
  }
  return { profile, readContext, client: {
    json: (method, path, body) => request(method, path, body),
    bytes: path => request('GET', path, undefined, { bytes: true }),
    async upload(asset) {
      const data = Buffer.from(asset.data, 'base64'); assert.equal(digest(data), asset.sha256, 'MIGRATION_FILE_CHECKSUM');
      assert.ok(data.length === asset.size && data.length <= 5 * 1024 * 1024 && ['application/pdf', 'text/plain', 'image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType), 'MIGRATION_FILE_TYPE');
      const form = new FormData(); form.append('file', new Blob([data], { type: asset.mimeType }), asset.originalName);
      return request('POST', '/client/files', form, { upload: true });
    },
  } };
}
