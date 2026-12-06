import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { runtimePolicyFiles } from './runtime-policy-files.mjs';

assert.equal(process.argv.length, 3, 'Use prepare-context.mjs <new-output-directory>');
const root = process.cwd(), output = resolve(process.argv[2]);
assert.ok(!existsSync(output), 'Refuse to overwrite an existing context');
assert.ok(relative(root, output).startsWith('.artifacts/'), 'Export only inside this project .artifacts directory');
assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(), '', 'Commit and verify all delivery changes first');
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const paths = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc',
  'apps/api/package.json', 'apps/api/nest-cli.json', 'apps/api/tsconfig.json',
  'apps/api/src', 'apps/api/prisma', 'apps/api/prisma.config.mjs',
  'apps/web/package.json', 'apps/web/next.config.mjs', 'apps/web/tsconfig.json', 'apps/web/app',
  'packages', 'fixtures/ai-itrade/industry-samples-v2026-12/samples.json',
  'scripts/build-workspace-package.mjs', 'scripts/run-app.mjs', 'scripts/runtime-environment.cjs',
  'scripts/runtime-environment.d.cts', 'scripts/plugin-launch-policy.mjs', 'scripts/port-availability.mjs',
  'scripts/prisma-schema.mjs', 'ops/ai-itrade-release', 'docs/governance/SOURCE_PROVENANCE.md'];
paths.push(...runtimePolicyFiles.flatMap(file => [file, file.replace(/\.cjs$/, '.d.cts')]));
for (const file of ['LICENSE', 'LICENSE.md', 'NOTICE']) if (existsSync(file)) paths.push(file);
const members = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD', '--', ...paths], { encoding: 'utf8', maxBuffer: 8e6 }).trim().split('\n');
for (const path of members) assert.ok(!path.split('/').some(part => part.startsWith('._') || ['.git', '.local-data', '.artifacts', 'node_modules'].includes(part)) &&
  !/(?:^|\/)\.env(?:$|\.)/.test(path) && !/\.(?:pem|key|p12|dump)$/.test(path), 'Forbidden build input');
mkdirSync(output, { recursive: true });
const archive = resolve(output, 'source.tar');
execFileSync('git', ['archive', '--format=tar', '--output=' + archive, 'HEAD', ...paths]);
// External volumes may create AppleDouble sidecars on EVERY file write. Seal
// Git's regular-file bytes directly into a tar; never send filesystem metadata
// to Docker, move the business repository, or delete existing sidecars.
execFileSync('python3', ['ops/ai-itrade-release/seal-context.py', archive,
  resolve(output, 'context.tar'), sourceSha], { stdio: 'inherit' });
rmSync(archive);
const manifest = JSON.parse(readFileSync(resolve(output, 'BUILD-CONTEXT.json'), 'utf8'));
console.log(JSON.stringify({ status: 'PASS', sourceSha, files: manifest.files.length, output,
  buildInput: resolve(output, 'context.tar') }));
