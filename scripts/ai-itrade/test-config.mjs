import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import environment from '../runtime-environment.cjs';

export const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
export const profile = Object.freeze({ database: 'ai_itrade_test', user: 'ai_itrade_test', port: 55440,
  container: 'ai-itrade-test-postgres', volume: 'ai-itrade-test-postgres-data', image: 'postgres:16-alpine' });
export const directory = resolve(root, '.local-data/ai-itrade/test');
export const paths = { owner: resolve(directory, 'owner.json'), env: resolve(directory, '.env'), dockerEnv: resolve(directory, 'postgres.env'), credentials: resolve(directory, 'synthetic-accounts.json') };
export function assertPrivatePath(path) {
  assert.ok(relative(directory, path) === '' || !relative(directory, path).startsWith('..'));
  let cursor = path;
  while (cursor !== root) { assert.ok(!lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink(), 'Test path cannot traverse symlinks'); cursor = dirname(cursor); }
}
export function privateJson(path, value, exclusive = false) {
  assertPrivatePath(path); writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: exclusive ? 'wx' : 'w' });
}
export function docker(args) {
  const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|TMPDIR|LANG|LC_ALL)$/i.test(k)));
  return execFileSync('docker', args, { env: safeEnv, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 2 ** 22 }).trim();
}
export function localContext(owner) {
  const context = docker(['context', 'show']);
  const endpoint = JSON.parse(docker(['context', 'inspect', context, '--format', '{{json .Endpoints.docker}}']));
  assert.ok(endpoint.Host?.startsWith('unix://') && !endpoint.SkipTLSVerify, 'Only local Unix-socket Docker is permitted');
  if (owner) { assert.equal(context, owner.context); assert.equal(endpoint.Host, owner.endpoint); }
  return { context, endpoint: endpoint.Host };
}
export function validateTestValues(values) {
  assert.equal(values.RUNTIME_PROFILE, 'project'); assert.equal(values.PROJECT_ID, 'ai-itrade'); assert.equal(values.APP_ENV, 'test');
  assert.ok(!values.DATABASE_URL, 'Development DATABASE_URL is forbidden for this test tool');
  const url = new URL(values.TEST_DATABASE_URL);
  assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, String(profile.port));
  assert.equal(url.pathname, '/' + profile.database); assert.equal(decodeURIComponent(url.username), profile.user);
  assert.equal(url.protocol, 'postgresql:'); assert.equal(url.search, '?schema=public'); assert.equal(url.hash, '');
  const runtime = environment.resolveRuntimeEnvironment({ ...values, NODE_ENV: 'test' });
  assert.equal(runtime.databaseTarget.database, profile.database); assert.equal(runtime.databaseTarget.user, profile.user);
  assert.equal(runtime.databaseTarget.port, profile.port); assert.equal(runtime.environment, 'test');
  return runtime;
}
export function loadTestState() {
  for (const path of Object.values(paths)) assertPrivatePath(path);
  const owner = JSON.parse(readFileSync(paths.owner, 'utf8'));
  assert.equal(owner.repository, root); assert.equal(owner.project, 'ai-itrade'); assert.equal(owner.environment, 'test');
  assert.equal(owner.database, profile.database); assert.match(owner.instanceId, /^[a-f0-9-]{36}$/);
  const values = parseEnv(readFileSync(paths.env, 'utf8'));
  for (const key of ['PROJECT_ID', 'APP_ENV', 'TEST_DATABASE_URL', 'DATABASE_URL']) {
    if (process.env[key] !== undefined) assert.equal(process.env[key], values[key] ?? '', 'Conflicting explicit ' + key);
  }
  validateTestValues(values); localContext(owner);
  return { owner, values };
}
export function initializeTestFiles() {
  if (existsSync(paths.owner)) return loadTestState();
  const context = localContext();
  assert.ok(!docker(['ps', '-a', '--format', '{{.Names}}']).split('\n').includes(profile.container), 'Unowned container exists');
  assert.ok(!docker(['volume', 'ls', '--format', '{{.Name}}']).split('\n').includes(profile.volume), 'Unowned volume exists');
  for (const path of Object.values(paths)) assert.ok(!existsSync(path), 'Unowned test configuration exists');
  assertPrivatePath(directory); mkdirSync(directory, { recursive: true, mode: 0o700 });
  execFileSync('git', ['check-ignore', '--quiet', paths.env], { cwd: root, stdio: 'ignore' });
  const password = randomBytes(32).toString('hex');
  const values = { RUNTIME_PROFILE: 'project', AIJ_PROJECT_ROOT: root, PROJECT_ID: 'ai-itrade', APP_ENV: 'test',
    WEB_PORT: '4775', API_PORT: '4776', WEB_URL: 'http://127.0.0.1:4775', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api',
    JWT_ISSUER: 'urn:aij:ai-itrade:test:api', COOKIE_PREFIX: 'ai_itrade_test', LOCAL_STORAGE_ROOT: '.local-data/ai-itrade/test/storage',
    AUTH_ENABLED: 'true', CLIENT_AUTH_ENABLED: 'true', DATABASE_ENABLED: 'true', STORAGE_ENABLED: 'false', ASYNC_RUNTIME_ENABLED: 'false', ENABLED_PLUGINS: 'ai-itrade',
    DATABASE_URL: '', TEST_DATABASE_URL: `postgresql://${profile.user}:${password}@127.0.0.1:${profile.port}/${profile.database}?schema=public`,
    JWT_SECRET: randomBytes(32).toString('hex'), CLIENT_JWT_SECRET: randomBytes(32).toString('hex'), CLIENT_AUTH_RATE_LIMIT_SECRET: randomBytes(32).toString('hex'), CLIENT_AUTH_TOKEN_SECRET: randomBytes(32).toString('hex') };
  validateTestValues(values);
  writeFileSync(paths.env, Object.entries(values).map(([k, v]) => k + '=' + v).join('\n') + '\n', { mode: 0o600, flag: 'wx' });
  writeFileSync(paths.dockerEnv, `POSTGRES_DB=${profile.database}\nPOSTGRES_USER=${profile.user}\nPOSTGRES_PASSWORD=${password}\nPOSTGRES_HOST_AUTH_METHOD=scram-sha-256\n`, { mode: 0o600, flag: 'wx' });
  const owner = { repository: root, project: 'ai-itrade', environment: 'test', database: profile.database, instanceId: randomUUID(), ...context,
    imageId: docker(['image', 'inspect', profile.image, '--format', '{{.Id}}']), createdAt: new Date().toISOString() };
  privateJson(paths.owner, owner, true);
  return { owner, values };
}
