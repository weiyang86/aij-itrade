import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
const git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const baseline = 'af3a0bb72eb050cc6fd2636d03a192673ebac298';
const candidates = [...new Set([...git(['diff', '--name-only', baseline]).split('\n'), ...git(['ls-files', '--others', '--exclude-standard']).split('\n')])];
const files = candidates.filter(p => /^(apps|scripts)\//.test(p) && /\.(?:mjs|cjs|ts|tsx)$/.test(p));
assert.ok(files.length > 25 && files.length < 160);
const result = spawnSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { stdio: 'inherit' });
process.exitCode = result.status || (result.error ? 1 : 0);
