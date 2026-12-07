import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { digest } from './migration/format.mjs';
import { assertPrivateOutput } from './migration/cli.mjs';
import { privateJsonWrite } from './migration/private-io.mjs';

const out = resolve(process.argv[2] ?? '.local-data/ai-itrade/migrations/B48/delivery');
await assertPrivateOutput(join(out, 'toolkit-manifest.json'));
await mkdir(out, { mode: 0o700 });
const stage = join(out, 'ai-itrade-migration'); await mkdir(stage, { mode: 0o700 });
await mkdir(join(stage, 'examples'), { mode: 0o700 });
const source = 'scripts/ai-itrade/migration', hashes = {};
const names = ['README.md', ...(await readdir(source)).filter(name => /^[a-z][a-z0-9.-]*\.mjs$/.test(name)),
  ...(await readdir(join(source, 'examples'))).filter(name => /^[a-z][a-z0-9.-]*\.json$/.test(name)).map(name => 'examples/' + name)];
for (const name of names.sort()) {
  assert.ok(!name.includes('..')); const path = join(source, name), bytes = await readFile(path);
  hashes[name] = digest(bytes); await copyFile(path, join(stage, name)); await chmod(join(stage, name), 0o644);
}
await privateJsonWrite(join(stage, 'toolkit-manifest.json'), { format: 'ai-itrade-migration-toolkit/v1', baselineSha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), files: hashes, actualBusinessDataIncluded: false });
const archive = join(out, 'AI-iTrade-business-migration-toolkit.tar.gz');
execFileSync('tar', ['--no-xattrs', '--exclude=._*', '--exclude=.DS_Store', '-czf', archive, '-C', out, 'ai-itrade-migration'], { env: { ...process.env, COPYFILE_DISABLE: '1' } }); await chmod(archive, 0o600);
const members = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split('\n').filter(name => !name.endsWith('/'));
assert.deepEqual(members.sort(), [...names, 'toolkit-manifest.json'].map(name => 'ai-itrade-migration/' + name).sort(), 'DELIVERY_CONTENT_MISMATCH');
const manifest = { archive, sha256: digest(await readFile(archive)), files: names.length + 1, actualBusinessDataIncluded: false, hashes };
await privateJsonWrite(join(out, 'delivery-manifest.json'), manifest);
console.log(JSON.stringify({ archive, sha256: manifest.sha256, files: manifest.files, actualBusinessDataIncluded: false }));
