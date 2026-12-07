import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main, assertPrivateOutput } from './cli.mjs';
import { digest, sealBundle } from './format.mjs';
import { privateJsonRead, privateWrite } from './private-io.mjs';

const examplePath = fileURLToPath(new URL('./examples/three-industries.json', import.meta.url));
test('portable CLI validates encrypted source and extracts original bytes privately without network', async () => {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'itrade-cli-'));
  try {
    const bundle = JSON.parse(await readFile(examplePath, 'utf8')), sealed = sealBundle(bundle);
    const packagePath = join(dir, 'data.aitrade'), keyPath = join(dir, 'data.key');
    await privateWrite(packagePath, sealed.bytes); await privateWrite(keyPath, sealed.key);
    const args = ['--package', packagePath, '--key', keyPath];
    const inspected = await main(['inspect', ...args]); assert.equal(inspected.packageId, bundle.packageId);
    assert.deepEqual(inspected.counts, { marketing: 3, trade: 3, knowledge: 3, catalog: 9, archives: 3 });
    const out = join(dir, 'extracted'); const extracted = await main(['extract', ...args, '--out-dir', out]);
    assert.equal(extracted.files, 1); const index = await privateJsonRead(join(out, 'index.json'));
    const bytes = await readFile(join(out, index.files[0].file)); assert.equal(digest(bytes), bundle.assets[0].sha256);
    assert.equal((await stat(join(out, 'business-snapshot.json'))).mode & 0o077, 0);
    assert.deepEqual(await privateJsonRead(join(out, 'business-snapshot.json')), bundle);
    await assert.rejects(main(['extract', ...args, '--out-dir', out]), { code: 'EEXIST' });
    await assert.rejects(main(['inspect', '--example', examplePath, '--key', keyPath]), /AMBIGUOUS/);
    await assert.rejects(main(['inspect', '--unknown', 'x']), /UNKNOWN_ARGUMENT/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('real artifacts cannot be emitted into tracked or unignored repository paths', async () => {
  // This assertion is repo-only; portable archive users run the first test above.
  const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
  try { await stat(join(root, '.git')); } catch { return; }
  await assert.rejects(assertPrivateOutput(join(root, 'docs', 'private-business.aitrade')), /GIT_IGNORED/);
  await assertPrivateOutput(join(root, '.local-data', 'private-business.aitrade'));
});
