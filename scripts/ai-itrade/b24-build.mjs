// Root production compilation only, using the original isolated TEST environment.
// This is not a production database operation or a server deployment.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { assertPortAvailable } from '../port-availability.mjs';
const webOnly = process.argv[2] === '--web-only';
assert.deepEqual(process.argv.slice(2), [webOnly ? '--web-only' : '--execute']);
await withTestDatabase(async () => {});
await assertPortAvailable(4775); await assertPortAvailable(4776);
const { values } = loadTestState();
const env = { ...process.env, ...values, AIJ_NEXT_DIST_DIR: '.next-b24-customer' };
const paths = ['apps/web/tsconfig.json', 'apps/web/next-env.d.ts'];
const before = paths.map(path => [path, readFileSync(resolve(root, path))]);
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const changed = [...new Set((git(['diff', '--name-only', '63d35a00e0cd3b706bd08257cd1c841ffe5ed193']) + '\n' + git(['ls-files', '--others', '--exclude-standard'])).trim().split('\n'))]
  .filter(path => path.startsWith('apps/') && /\.(?:tsx?|mjs|css|json)$/.test(path) && !path.split('/').some(part => part.startsWith('._'))).sort();
const digest = () => createHash('sha256').update(JSON.stringify(changed.map(path => [path, createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')]))).digest('hex');
const inputSha256 = digest(), builds = [];
const apiInputSha256 = createHash('sha256').update(JSON.stringify(changed.filter(path => path.startsWith('apps/api/')).map(path => [path, createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')]))).digest('hex');
if (webOnly) {
  const previous = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B24-build.json'), 'utf8'));
  // A failed Web retry does not invalidate the unchanged successful API artifact.
  assert.ok(['PASS', 'FAIL'].includes(previous.status));
  assert.equal(apiInputSha256, previous.apiInputSha256, 'API inputs changed since the successful B24 API build');
  const api = previous.builds.find(build => build.app === 'api'); assert.equal(api.exitCode, 0);
  builds.push({ ...api, reusedUnchangedApiInputs: true });
}
let passed = true;
try {
  for (const app of webOnly ? ['web'] : ['api', 'web']) {
    const startedAt = new Date().toISOString();
    const result = spawnSync(process.execPath, ['scripts/run-app.mjs', app, 'build'], { cwd: root, env, stdio: 'inherit', timeout: 600000 });
    builds.push({ app, startedAt, exitCode: result.status, finishedAt: new Date().toISOString() });
    if (result.status !== 0) { passed = false; break; }
  }
} finally {
  // Next's generated build typing paths are not an intended source change.
  for (const [path, bytes] of before) writeFileSync(resolve(root, path), bytes);
}
assert.equal(digest(), inputSha256, 'Application inputs changed during build');
const evidence = { status: passed ? 'PASS' : 'FAIL', builds, inputSha256, apiInputSha256, changedApplicationInputs: changed,
  frameworkNodeEnv: 'production', applicationEnvironment: 'test', database: '127.0.0.1:55440/ai_itrade_test',
  node: process.version, platform: process.platform, architecture: process.arch, serverAcceptance: 'NOT_RUN',
  newModelRequests: 0, preservedGeneratedTypingInputs: true };
writeFileSync(resolve(root, '.artifacts/itrade-test/B24-build.json'), JSON.stringify(evidence, null, 2), { mode: 0o600 });
console.log(JSON.stringify(evidence)); if (!passed) process.exitCode = 1;
