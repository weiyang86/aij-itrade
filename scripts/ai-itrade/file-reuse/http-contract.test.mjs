import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assertHttpValues, assertSafeList, assertSafePayload } from './http-contract.mjs';
import { declaration } from './resources.mjs';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const values = { PROJECT_ID: 'ai-itrade', APP_ENV: 'test', RUNTIME_PROFILE: 'project', COOKIE_PREFIX: 'ai_itrade_test', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4776/api',
  WEB_URL: 'http://127.0.0.1:4775', LOCAL_STORAGE_ROOT: '.local-data/ai-itrade/test/storage',
  AUTH_ENABLED: 'true', CLIENT_AUTH_ENABLED: 'true', DATABASE_ENABLED: 'true', STORAGE_ENABLED: 'true' };

test('HTTP target refuses remote URLs, source storage, disabled capabilities and foreign environments', () => {
  assertHttpValues(values);
  for (const [key, value] of Object.entries({ PROJECT_ID: 'aij-foundation', APP_ENV: 'development', RUNTIME_PROFILE: 'host', COOKIE_PREFIX: 'foreign',
    NEXT_PUBLIC_API_URL: 'https://example.test/api', WEB_URL: 'http://localhost:4775', LOCAL_STORAGE_ROOT: '/tmp/storage',
    AUTH_ENABLED: 'false', CLIENT_AUTH_ENABLED: 'false', DATABASE_ENABLED: 'false', STORAGE_ENABLED: 'false' })) {
    assert.throws(() => assertHttpValues({ ...values, [key]: value }));
  }
});

test('HTTP evidence checks forbid secrets, object keys and hashes while allowing safe upload checksum', () => {
  assertSafePayload({ id: 'synthetic', checksum: 'public-upload-sha256' }, ['private-canary']);
  for (const value of [{ text: 'private-canary' }, { objectKey: 'key' }, { object_key: 'key' }, { passwordHash: 'hash' },
    { filename: 'internal.txt' }, '$2b$12$password-hash']) assert.throws(() => assertSafePayload(value, ['private-canary']));
  const safe = { items: [{ id: 'synthetic', originalName: 'test.txt', size: 1, status: 'active' }], total: 1 };
  assert.equal(assertSafeList(safe), safe);
  for (const key of ['path', 'objectKey', 'checksum', 'storageType', 'projectId', 'workspaceId', 'pluginCode', 'filename']) {
    assert.throws(() => assertSafeList({ ...safe, items: [{ ...safe.items[0], [key]: 'private' }] }));
  }
});

test('source contracts match existing permission, page, storage gates, scope and download integrity', () => {
  const permission = declaration.permissions[0];
  assert.ok(read('apps/web/app/auth/files/page.tsx').includes('AdminShell permission="' + permission.permissionCode + '"'));
  assert.ok(read('apps/api/src/menus/menu-availability.service.ts').includes('"/auth/files"'));
  assert.ok(read('apps/api/src/files/admin-files.controller.ts').includes('@Permissions(FILE_READ_PERMISSION)'));
  const seed = read('scripts/database/seed.mjs');
  assert.ok(seed.includes('filePolicy.FILE_READ_DEFINITION'));
  assert.match(seed, /VALUES \(\$1,\$2,\$3,'api','core',\$4,\$5,CURRENT_TIMESTAMP\)/);
  const client = read('apps/api/src/files/client-files.service.ts');
  for (const text of ['"text/plain"', 'ownerId: member.id', 'workspaceId: null', 'pluginCode: null', 'this.content.read(asset)']) assert.ok(client.includes(text));
  assert.ok(read('apps/api/src/files/admin-files.service.ts').includes('projectId: this.config.getOrThrow<string>("projectId")'));
  const content = read('apps/api/src/files/file-content.service.ts');
  assert.ok(content.includes('bytes.length !== asset.size')); assert.ok(content.includes('createHash("sha256")'));
  const app = read('apps/api/src/app.module.ts');
  assert.ok(app.includes('runtime.capabilities.clientAuth && runtime.capabilities.storage ? [ClientFilesModule]'));
  assert.ok(app.includes('runtime.capabilities.storage ? [AdminFilesModule]'));
});
