import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: 'apps/api/tsconfig.json', transpileOnly: true });
const { loginITradeClient, loadITradeClientContext, loadEnterpriseDirectory, loadEnterpriseContext, hostError } = require('../../../apps/web/app/ai-itrade/_host/adapters.ts');

test('login adapter refuses unconfigured service and unsupported phone without contacting a demo service', async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('unexpected fetch'); };
  try {
    const email = await loginITradeClient({ method: 'email', identifier: 'synthetic@example.invalid', password: 'unusable-test-value' }, false);
    const phone = await loginITradeClient({ method: 'phone', identifier: '+8600000000000', password: 'unusable-test-value' }, true);
    assert.equal(email.authenticated, false); assert.equal(email.error.code, 'CLIENT_AUTH_NOT_CONFIGURED');
    assert.equal(phone.authenticated, false); assert.equal(phone.error.code, 'LOGIN_METHOD_NOT_CONFIGURED'); assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test('enterprise reads send only an encoded selection using the existing private Cookie transport', async () => {
  const original = globalThis.fetch, previous = process.env.NEXT_PUBLIC_API_URL, sent = [];
  process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:1/api';
  globalThis.fetch = async (url, options) => { sent.push({ url, options }); return Response.json({ success: true, data: { serverResult: true }, message: "success" }); };
  try {
    assert.deepEqual(await loadEnterpriseDirectory(), { serverResult: true });
    assert.deepEqual(await loadEnterpriseContext('company?role=admin&projectId=foreign'), { serverResult: true });
    assert.equal(sent[0].url, 'http://127.0.0.1:1/api/client/plugins/ai-itrade/enterprises');
    assert.equal(sent[1].url, 'http://127.0.0.1:1/api/client/plugins/ai-itrade/enterprise-context?enterpriseId=company%3Frole%3Dadmin%26projectId%3Dforeign');
    for (const { options } of sent) {
      assert.equal(options.credentials, 'include'); assert.equal(options.cache, 'no-store');
      assert.equal(options.headers.has('authorization'), false); assert.equal(options.headers.has('x-aij-workspace-id'), false);
      assert.match(options.headers.get('x-correlation-id'), /^[0-9a-f-]{36}$/);
    }
  } finally { globalThis.fetch = original; if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previous; }
});

test('enterprise rejection keeps the fresh request correlation without returning any stale context', async () => {
  const original = globalThis.fetch, previous = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:1/api';
  let correlationId;
  globalThis.fetch = async (_url, options) => { correlationId = options.headers.get('x-correlation-id'); return Response.json({ success: false, data: null }, { status: 403 }); };
  try {
    let failure; try { await loadEnterpriseContext('revoked-company'); } catch (error) { failure = error; }
    assert.equal(hostError(failure).code, 'ACCESS_DENIED'); assert.equal(hostError(failure).correlationId, correlationId);
  } finally { globalThis.fetch = original; if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previous; }
});

test('client context adapter uses AIJ cookie transport, scope header and retains failure correlation without creating identity', async () => {
  const original = globalThis.fetch, previous = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:1/api';
  let sent;
  globalThis.fetch = async (url, options) => { sent = { url, options }; return new Response('{}', { status: 403 }); };
  try {
    let failure;
    try { await loadITradeClientContext('scope-needing-server-validation'); } catch (error) { failure = error; }
    assert.equal(sent.url, 'http://127.0.0.1:1/api/client/plugins/ai-itrade/context');
    assert.equal(sent.options.credentials, 'include'); assert.equal(sent.options.cache, 'no-store');
    assert.equal(sent.options.headers.get('x-aij-workspace-id'), 'scope-needing-server-validation');
    const mapped = hostError(failure);
    assert.equal(mapped.code, 'ACCESS_DENIED'); assert.equal(mapped.correlationId, sent.options.headers.get('x-correlation-id'));
    assert.match(mapped.correlationId, /^[0-9a-f-]{36}$/);
  } finally {
    globalThis.fetch = original;
    if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previous;
  }
});

test('real email adapter confirms a matching Cookie identity after login and retains the original password', async () => {
  const original = globalThis.fetch, previous = process.env.NEXT_PUBLIC_API_URL, sent = [];
  process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:1/api';
  globalThis.fetch = async (url, options) => { sent.push({ url, options }); return Response.json({ success: true, data: { id: 'actual-member' }, message: 'ok' }); };
  try {
    assert.deepEqual(await loginITradeClient({ method: 'email', identifier: ' Mixed@Example.Test ', password: ' x ' }, true), { authenticated: true });
    assert.equal(sent.length, 2); assert.match(sent[0].url, /\/client\/auth\/login$/); assert.match(sent[1].url, /\/client\/auth\/me$/);
    assert.deepEqual(JSON.parse(sent[0].options.body), { email: 'Mixed@Example.Test', password: ' x ' });
    for (const { options } of sent) { assert.equal(options.credentials, 'include'); assert.equal(options.cache, 'no-store'); assert.match(options.headers.get('x-correlation-id'), /^[0-9a-f-]{36}$/); }
    assert.notEqual(sent[0].options.headers.get('x-correlation-id'), sent[1].options.headers.get('x-correlation-id'));
  } finally { globalThis.fetch = original; if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previous; }
});

test('a rejected, mismatched or malformed Cookie session never authenticates the email adapter', async () => {
  const original = globalThis.fetch, previous = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:1/api';
  const envelope = data => Response.json({ success: true, data, message: 'ok' });
  try {
    for (const response of [() => new Response('{}', { status: 401 }), () => envelope({ id: 'previous-account' }), () => envelope(null)]) {
      globalThis.fetch = async url => url.endsWith('/login') ? envelope({ id: 'new-account' }) : response();
      const result = await loginITradeClient({ method: 'email', identifier: 'client@example.test', password: 'x' }, true);
      assert.equal(result.authenticated, false); assert.ok(result.error.correlationId);
    }
  } finally { globalThis.fetch = original; if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previous; }
});
