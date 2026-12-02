import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
if (process.argv[2] === 'lint') {
  const git = args => execFileSync('git', args, { encoding: 'utf8' });
  const files = [...new Set((git(['diff', '--name-only', '63d35a00e0cd3b706bd08257cd1c841ffe5ed193']) + '\n' + git(['ls-files', '--others', '--exclude-standard'])).split('\n'))]
    .filter(f => /\.(?:ts|tsx|mjs|cjs)$/.test(f) && !f.split('/').some(p => p.startsWith('._')));
  assert.ok(files.length); execFileSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { stdio: 'inherit' });
} else if (process.argv[2] === 'evidence') {
  for (const name of ['http', 'native', 'build']) assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B24-' + name + '.json', 'utf8')).status, 'PASS', name);
  const budget = JSON.parse(readFileSync('.artifacts/itrade-test/B24-accounting.json', 'utf8'));
  assert.equal(budget.status, 'PASS'); assert.equal(budget.newModelRequests, 0); assert.equal(budget.historyPreserved, true);
} else throw Error('Unknown B24 check');
