// B25 changes Web presentation only. Reuse the exact previously verified API compilation.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { assertPortAvailable } from '../port-availability.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
await withTestDatabase(async () => {});
await assertPortAvailable(4775); await assertPortAvailable(4776);
const previous = JSON.parse(readFileSync('.artifacts/itrade-test/B24-build.json', 'utf8'));
assert.equal(previous.status, 'PASS');
const hashFiles = paths => createHash('sha256').update(JSON.stringify(paths.map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]))).digest('hex');
const originalApiFiles = previous.changedApplicationInputs.filter(path => path.startsWith('apps/api/'));
assert.equal(hashFiles(originalApiFiles), previous.apiInputSha256, 'API inputs changed; cannot reuse previous API compilation');
const git = args => execFileSync('git', args, { encoding: 'utf8' });
const changed = [...new Set((git(['diff', '--name-only', '68394003d9c2b1bb80c60738ed594dae59bbd760']) + '\n' + git(['ls-files', '--others', '--exclude-standard'])).trim().split('\n'))]
  .filter(path => path.startsWith('apps/') && /\.(?:tsx?|mjs|css|json)$/.test(path) && !path.split('/').some(p => p.startsWith('._'))).sort();
assert.ok(changed.length && changed.every(path => path.startsWith('apps/web/')), 'B25 must remain a Web-only change');
const apiEntrySha256 = createHash('sha256').update(readFileSync('apps/api/dist/main.js')).digest('hex');
const inputSha256 = hashFiles(changed), generated = ['apps/web/tsconfig.json', 'apps/web/next-env.d.ts'].map(path => [path, readFileSync(path)]);
const { values } = loadTestState();
let result;
try {
  result = spawnSync(process.execPath, ['scripts/run-app.mjs', 'web', 'build'], { cwd: root,
    env: { ...process.env, ...values, AIJ_NEXT_DIST_DIR: '.next-b25-customer' }, stdio: 'inherit', timeout: 600000 });
} finally { for (const [path, bytes] of generated) writeFileSync(path, bytes); }
assert.equal(hashFiles(changed), inputSha256, 'Web inputs changed during build');
assert.equal(createHash('sha256').update(readFileSync('apps/api/dist/main.js')).digest('hex'), apiEntrySha256);
const evidence = { status: result.status === 0 ? 'PASS' : 'FAIL', at: new Date().toISOString(),
  changedApplicationInputs: changed, inputSha256, originalApiFiles, originalApiInputSha256: previous.apiInputSha256,
  apiEntrySha256, apiReusedUnchanged: true, webExitCode: result.status, webDistDir: '.next-b25-customer',
  applicationEnvironment: 'test', frameworkNodeEnv: 'production', database: '127.0.0.1:55440/ai_itrade_test',
  node: process.version, newModelRequests: 0, dockerImageBuild: false, serverAcceptance: 'NOT_RUN' };
writeFileSync(resolve(root, '.artifacts/itrade-test/B25-build.json'), JSON.stringify(evidence, null, 2), { mode: 0o600 });
console.log(JSON.stringify(evidence)); if (result.status !== 0) process.exitCode = 1;
