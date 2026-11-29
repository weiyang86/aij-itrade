import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { resolve } from 'node:path';
const root = process.cwd();
const paths = execFileSync('git', ['diff', '--name-only', '6fcc009168a861767fe5f922a244d3cc8abf7b03'], {
  cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim().split('\n');
const fresh = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim().split('\n');
const files = [...new Set([...paths, ...fresh])].filter(path => /\.(?:ts|tsx|mjs)$/.test(path) && !path.split('/').some(p => p.startsWith('._'))
  && lstatSync(resolve(root, path), { throwIfNoEntry: false })?.isFile());
if (!files.length) throw new Error('No B9 implementation files');
execFileSync('pnpm', ['exec', 'eslint', ...files, '--max-warnings=0'], { cwd: root, stdio: 'inherit', timeout: 120000 });
