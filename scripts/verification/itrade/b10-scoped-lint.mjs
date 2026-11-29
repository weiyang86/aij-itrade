import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const read = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean);
const files = [...new Set([...read(['diff', '--name-only', '-z', '4a2269c', 'HEAD']), ...read(['diff', '--name-only', '-z', 'HEAD']), ...read(['ls-files', '--others', '--exclude-standard', '-z'])])]
  .filter(file => /\.(?:m?[jt]s|[jt]sx)$/.test(file) && !file.split('/').some(part => part.startsWith('._')));
assert.ok(files.length);
const result = spawnSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { stdio: 'inherit', timeout: 60000 });
assert.equal(result.status, 0);
writeFileSync('.artifacts/itrade-test/B10-root-lint.json', JSON.stringify({ status: 'PASS', files, basis: 'exact uncommitted root M paths only' }, null, 2) + '\n');
console.log(JSON.stringify({ status: 'PASS', files: files.length }));
