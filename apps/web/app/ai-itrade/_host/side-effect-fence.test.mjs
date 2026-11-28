import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../_components/marketing-workbench/tsconfig.json', import.meta.url)), transpileOnly: true });
const { SideEffectFence } = require('./side-effect-fence.ts');
test('unverified, focus revalidation and new session discard old export/download responses', () => {
  const fence = new SideEffectFence(); assert.throws(() => fence.begin());
  fence.activate(); const previous = fence.begin(); fence.invalidate();
  assert.throws(() => fence.issue({}, previous), error => { assert.equal(error.code, 'UI_RESPONSE_STALE'); assert.equal(error.name, 'AbortError'); assert.equal(error.status, undefined); return true; });
  fence.activate(); assert.throws(() => fence.issue({}, previous));
  const current = fence.issue({}, fence.begin()); let downloads = 0;
  fence.deliver(current, () => { downloads++; }); assert.equal(downloads, 1);
  assert.throws(() => fence.deliver(current, () => { downloads++; })); assert.equal(downloads, 1);
});
test('a validated response cannot trigger a download after logout/unmount/revalidation begins', () => {
  const fence = new SideEffectFence(); fence.activate();
  const response = fence.issue({}, fence.begin()); fence.invalidate();
  let downloads = 0; assert.throws(() => fence.deliver(response, () => { downloads++; })); assert.equal(downloads, 0);
  fence.activate(); assert.throws(() => fence.deliver(response, () => { downloads++; }));
  assert.equal(downloads, 0);
});
