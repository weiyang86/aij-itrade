import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
const git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const candidates = [...new Set([...git(['diff', '--name-only', '8e8a478']).split('\n'), ...git(['ls-files', '--others', '--exclude-standard']).split('\n')])];
const files = candidates.filter(p => /^(apps|scripts)\//.test(p) && /\.(?:mjs|cjs|ts|tsx)$/.test(p));
assert.ok(files.length > 20 && files.length < 65);
const result = spawnSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { stdio: 'inherit' }); process.exitCode = result.status || (result.error ? 1 : 0);
