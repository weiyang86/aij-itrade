import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { root, validateTestValues, assertPrivatePath } from '../../ai-itrade/test-config.mjs';
const secret = () => randomBytes(32).toString('hex');
const values = () => ({ RUNTIME_PROFILE: 'project', AIJ_PROJECT_ROOT: root, PROJECT_ID: 'ai-itrade', APP_ENV: 'test', WEB_PORT: '4775', API_PORT: '4776',
  WEB_URL: 'http://127.0.0.1:4775', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api', JWT_ISSUER: 'urn:aij:ai-itrade:test:api', COOKIE_PREFIX: 'ai_itrade_test', LOCAL_STORAGE_ROOT: '.local-data/ai-itrade/test/storage',
  AUTH_ENABLED: 'true', CLIENT_AUTH_ENABLED: 'true', DATABASE_ENABLED: 'true', DATABASE_URL: '', TEST_DATABASE_URL: 'postgresql://ai_itrade_test:' + secret() + '@127.0.0.1:55440/ai_itrade_test?schema=public',
  JWT_SECRET: secret(), CLIENT_JWT_SECRET: secret(), CLIENT_AUTH_RATE_LIMIT_SECRET: secret(), CLIENT_AUTH_TOKEN_SECRET: secret(), ENABLED_PLUGINS: 'ai-itrade' });
test('exact isolated test profile resolves without opening any database', () => {
  const runtime = validateTestValues(values()); assert.equal(runtime.databaseTarget.database, 'ai_itrade_test'); assert.equal(runtime.environment, 'test');
});
test('Foundation, foreign projects and non-test identities are rejected before a connection', () => {
  for (const change of [{ PROJECT_ID: 'aij-foundation' }, { APP_ENV: 'development' }, { APP_ENV: 'production' }, { DATABASE_URL: 'postgresql://foreign' }, { RUNTIME_PROFILE: 'host' }]) assert.throws(() => validateTestValues({ ...values(), ...change }));
});
test('only the owned loopback port/database/user URL is accepted', () => {
  const good = values();
  for (const change of [{ port: '55433' }, { port: '15435' }, { hostname: 'db.example.test' }, { pathname: '/aij_foundation_test' }, { username: 'postgres' }, { search: '?schema=other' }]) {
    const url = new URL(good.TEST_DATABASE_URL); Object.assign(url, change); assert.throws(() => validateTestValues({ ...good, TEST_DATABASE_URL: url.href }));
  }
});
test('private credentials cannot be written outside the project test directory', () => {
  assert.throws(() => assertPrivatePath('/tmp/foreign-credentials.json'));
  assert.throws(() => assertPrivatePath(root + '/.local-data/aij-foundation/test/credentials.json'));
});
