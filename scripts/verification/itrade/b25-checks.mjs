import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const git = args => execFileSync('git', args, { encoding: 'utf8' });
const changed = () => [...new Set((git(['diff', '--name-only', '68394003d9c2b1bb80c60738ed594dae59bbd760']) + '\n' + git(['ls-files', '--others', '--exclude-standard'])).split('\n'))]
  .filter(f => f && !f.split('/').some(p => p.startsWith('._')));
if (process.argv[2] === 'lint') {
  const files = changed().filter(f => /\.(?:ts|tsx|mjs|cjs)$/.test(f));
  assert.ok(files.length); execFileSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { stdio: 'inherit' });
} else if (process.argv[2] === 'scope') {
  assert.ok(changed().every(f => !f.startsWith('apps/api/') && !f.endsWith('pnpm-lock.yaml')));
  assert.ok(!changed().some(f => /(?:^|\/)\.env/.test(f)));
  const sample = JSON.parse(readFileSync('.artifacts/itrade-test/B25-producer-samples.json', 'utf8'));
  assert.equal(sample.serverProduced, true); assert.equal(sample.overview.metrics.length, 8);
} else if (process.argv[2] === 'evidence') {
  for (const name of ['http', 'native', 'build', 'accounting']) assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B25-' + name + '.json', 'utf8')).status, 'PASS', name);
  assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B25-accounting.json', 'utf8')).newModelRequests, 0);
  assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B25-build.json', 'utf8')).apiReusedUnchanged, true);
  const native = JSON.parse(readFileSync('.artifacts/itrade-test/B25-native.json', 'utf8'));
  assert.equal(native.actualLogoutAndEmailLogin, true);
  assert.equal(native.savedAnswerRecoveredAfterRelogin, true);
  assert.equal(native.secondAuthorizedEnterpriseMatchesServerAndOldContentCleared, true);
} else throw Error('Unknown B25 check');
