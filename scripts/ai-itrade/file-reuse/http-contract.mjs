import assert from 'node:assert/strict';

/** Fixed loopback host; never accept caller URLs, credentials or storage roots.
 * @param {Record<string, string>} values
 */
export function assertHttpValues(values) {
  assert.equal(values.PROJECT_ID, 'ai-itrade'); assert.equal(values.APP_ENV, 'test');
  assert.equal(values.RUNTIME_PROFILE, 'project'); assert.equal(values.COOKIE_PREFIX, 'ai_itrade_test');
  assert.equal(values.NEXT_PUBLIC_API_URL, 'http://127.0.0.1:4776/api');
  assert.equal(values.WEB_URL, 'http://127.0.0.1:4775');
  assert.equal(values.LOCAL_STORAGE_ROOT, '.local-data/ai-itrade/test/storage');
  for (const key of ['AUTH_ENABLED', 'CLIENT_AUTH_ENABLED', 'DATABASE_ENABLED', 'STORAGE_ENABLED']) assert.equal(values[key], 'true');
}

/** Never echo a rejected value in the assertion message.
 * @param {unknown} value @param {readonly string[]} forbidden
 */
export function assertSafePayload(value, forbidden) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const secret of forbidden) if (secret) assert.ok(!text.includes(secret), 'Sensitive material in HTTP payload');
  assert.ok(!/\$2[aby]\$\d\d\$/.test(text), 'Password hash in HTTP payload');
  assert.ok(!/"(?:objectKey|object_key|passwordHash|password_hash|storageRoot|storage_root|filename)"\s*:/.test(text), 'Storage or authentication internals in HTTP payload');
}

/** List responses intentionally hide the checksum; upload may return it.
 * @param {unknown} value
 */
export function assertSafeList(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  const page = /** @type {{items: Record<string, unknown>[], total: number}} */ (value);
  assert.ok(Array.isArray(page.items) && Number.isInteger(page.total));
  for (const item of page.items) for (const key of ['path', 'objectKey', 'checksum', 'storageType', 'projectId', 'workspaceId', 'pluginCode', 'filename']) {
    assert.equal(Object.hasOwn(item, key), false, 'List exposed storage or scope internals');
  }
  return page;
}
