import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const mode = process.argv[2];
const root = process.cwd();
const read = path => readFileSync(resolve(root, path), 'utf8');
if (mode === 'environment') {
  assert.equal(process.versions.node.split('.')[0], '24');
  const expected = JSON.parse(read('package.json')).packageManager;
  assert.equal(expected, 'pnpm@10.0.0');
  assert.equal(execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim(), expected.split('@')[1]);
  assert.match(read('pnpm-lock.yaml'), /lockfileVersion: '9.0'/);
  for (const path of ['node_modules', 'apps/web/node_modules', 'apps/api/node_modules']) {
    assert.ok(!relative(realpathSync(root), realpathSync(resolve(root, path))).startsWith('..'), path + ' escapes business repository');
  }
  console.log(JSON.stringify({ node: process.versions.node, packageManager: expected, independentInstall: true }));
} else if (mode === 'IT-001') {
  const report = read('docs/ai-itrade/execution/IT-001-baseline.md');
  for (const [name, hash] of [
    ['AI-iTrade-Brain.html', 'df68b17bb2d54db6ec8eea1dede92c9d7cf4e24c287d208564dbe30d8393866f'],
    ['AIJ-Foundation-AI-iTrade-Admin.html', '00b50d998a8ec0bb96fa0d007c8385bfe02bf86ab37854bd6ddb7c62010c5974'],
    ['appendix-1-scope.md', 'ce74d80baebd685de43ab3ed017b2396dc774f99346e26ef66d925522773ed0d'],
    ['appendix-2-acceptance.md', '84f87e5c9ed59a427c37e08234445cd500bec80ee68f4bbcf7926b5ec11aa459']
  ]) {
    assert.equal(createHash('sha256').update(readFileSync(resolve(root, 'docs/ai-itrade/baseline', name))).digest('hex'), hash);
    assert.ok(report.includes(hash), name + ' absent in audit');
  }
  const sourcePaths = [...report.matchAll(/`((?:apps|packages|scripts)\/[\w./-]+\.(?:tsx?|mjs|cjs))`/g)].map(match => match[1]);
  assert.ok(new Set(sourcePaths).size >= 6);
  for (const path of sourcePaths) assert.ok(existsSync(resolve(root, path)), 'missing source: ' + path);
  assert.match(report, /AT-10 仅完成部分核验/);
  assert.match(report, /DATABASE_NOT_CONFIGURED/);
  assert.match(report, /origin\/dev/);
  assert.match(report, /16\.4\.5/);
  assert.match(report, /STOP/);
  console.log(JSON.stringify({ verified: 'audit-delivery', originalMaterials: 4, sourcePaths: sourcePaths.length, smoke: 'NOT_VERIFIED' }));
} else {
  throw new Error('Unknown AI-iTrade baseline check');
}
