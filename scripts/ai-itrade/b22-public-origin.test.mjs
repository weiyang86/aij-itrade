import assert from 'node:assert/strict';
import test from 'node:test';
import environment from '../runtime-environment.cjs';
import { resolveApiConsumerUrl } from '../../apps/web/next.config.mjs';

const configuration = patch => ({ RUNTIME_PROFILE: 'project', PROJECT_ID: 'ai-itrade', APP_ENV: 'production',
  WEB_PORT: '4775', API_PORT: '4776', WEB_URL: 'http://127.0.0.1:4775', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api',
  JWT_ISSUER: 'urn:aij:ai-itrade:production:api', COOKIE_PREFIX: 'ai_itrade_production',
  LOCAL_STORAGE_ROOT: '.local-data/ai-itrade/production/storage', ENABLED_PLUGINS: 'ai-itrade', TRUST_PROXY_HOPS: '1',
  AIJ_PUBLIC_ORIGIN: 'https://itrade.example.test', ...patch });

test('explicit production browser origin drives exact original admission, retaining internal listeners and same-origin API', () => {
  const runtime = environment.resolveRuntimeEnvironment(configuration());
  assert.equal(runtime.webUrl, 'https://itrade.example.test');
  assert.equal(runtime.origin, runtime.webUrl); assert.equal(runtime.apiUrl, runtime.webUrl + '/api');
  assert.equal(runtime.listenHost, '127.0.0.1'); assert.equal(runtime.internalWebUrl, 'http://127.0.0.1:4775');
  assert.equal(runtime.internalApiUrl, 'http://127.0.0.1:4776/api'); assert.equal(runtime.trustProxyHops, 1);
  assert.equal(runtime.namespace, 'ai-itrade:production'); assert.equal(resolveApiConsumerUrl(runtime), '/api');
  const child = environment.resolveRuntimeEnvironment(configuration({ WEB_URL: runtime.internalWebUrl, NEXT_PUBLIC_API_URL: runtime.internalApiUrl }));
  assert.equal(child.webUrl, runtime.webUrl); assert.equal(child.clientSessionCookie, runtime.clientSessionCookie);
});

test('public deployment cannot be selected by request headers, another project, local/test namespace or proxy bypass', () => {
  for (const patch of [{ APP_ENV: 'test', JWT_ISSUER: 'urn:aij:ai-itrade:test:api', COOKIE_PREFIX: 'ai_itrade_test', LOCAL_STORAGE_ROOT: '.local-data/ai-itrade/test/storage' },
    { PROJECT_ID: 'other', JWT_ISSUER: 'urn:aij:other:production:api', COOKIE_PREFIX: 'other_production', LOCAL_STORAGE_ROOT: '.local-data/other/production/storage' },
    { TRUST_PROXY_HOPS: '0' }, { TRUST_PROXY_HOPS: '2' }, { ENABLED_PLUGINS: '' }]) {
    assert.throws(() => environment.resolveRuntimeEnvironment(configuration(patch)), /AIJ_PUBLIC_ORIGIN/);
  }
  const original = configuration(); delete original.AIJ_PUBLIC_ORIGIN;
  const local = environment.resolveRuntimeEnvironment(original); assert.equal(local.webUrl, original.WEB_URL);
  assert.equal(resolveApiConsumerUrl(local), original.NEXT_PUBLIC_API_URL);
});

test('untrusted origins and mismatched browser API policy fail without echoing sensitive URL values', () => {
  for (const value of ['http://itrade.example.test', 'https://user:sentinel@itrade.example.test', 'https://itrade.example.test/path',
    'https://itrade.example.test?sentinel=1', 'https://itrade.example.test#sentinel', 'https://localhost', 'https://127.0.0.1',
    'https://site.internal', 'https://itrade.example.test:8443', 'not-a-url']) {
    assert.throws(() => environment.resolveRuntimeEnvironment(configuration({ AIJ_PUBLIC_ORIGIN: value })), e => /AIJ_PUBLIC_ORIGIN/.test(e.message) && !e.message.includes('sentinel'));
  }
  const runtime = environment.resolveRuntimeEnvironment(configuration());
  assert.throws(() => resolveApiConsumerUrl(runtime, '/api'));
  assert.throws(() => resolveApiConsumerUrl({ ...runtime, apiUrl: 'https://other.example.test/api' }));
});
