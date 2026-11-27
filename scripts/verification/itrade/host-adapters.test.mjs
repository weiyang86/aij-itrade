import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: 'apps/api/tsconfig.json', transpileOnly: true });
const { loginITradeClient, loadITradeClientContext, hostError } = require('../../../apps/web/app/ai-itrade/_host/adapters.ts');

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
