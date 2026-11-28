import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n');
const paths = ['apps/api/src', 'apps/web/app', 'scripts'];
const files = [...new Set([...git(['diff', '--name-only', '8ff93eb480c20c3dd3e8660f93968e923bf4ee8b', '--', ...paths]),
  ...git(['ls-files', '--others', '--exclude-standard', '--', ...paths])])].filter(path => /\.(?:ts|tsx|js|mjs|cjs)$/.test(path) && !path.split('/').some(part => part.startsWith('._')));
assert.ok(files.length > 0 && files.every(path => paths.some(base => path.startsWith(base + '/')) && !path.includes('..')));
execFileSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { cwd: root, stdio: 'inherit' });
console.log(JSON.stringify({ status: 'PASS', scopedFiles: files.length, base: '8ff93eb' }));
