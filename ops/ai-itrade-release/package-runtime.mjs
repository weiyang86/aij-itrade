import assert from 'node:assert/strict';
import process from 'node:process';
import console from 'node:console';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { runtimePolicyFiles } from './runtime-policy-files.mjs';

const [output, sourceSha] = process.argv.slice(2);
assert.equal(process.argv.length, 4); assert.match(sourceSha, /^[0-9a-f]{40}$/);
const root = resolve('.'), destination = resolve(output);
assert.ok(!existsSync(destination), 'Refuse to overwrite a runtime directory');
assert.ok(relative(root, destination).startsWith('..') || destination === '/runtime', 'Runtime output must be outside the source tree');
assert.ok(existsSync('apps/api/dist/main.js')); assert.ok(existsSync('apps/web/.next/BUILD_ID'));
mkdirSync(destination, { recursive: true });
function copy(path, filter) {
  assert.ok(existsSync(path), 'Missing runtime input: ' + path);
  cpSync(resolve(path), resolve(destination, path), { recursive: true, filter, dereference: false });
}
for (const path of ['package.json', 'pnpm-workspace.yaml', 'node_modules', 'apps/api/node_modules', 'apps/web/node_modules', 'apps/api/package.json',
  'apps/api/prisma', 'apps/api/prisma.config.mjs', 'apps/web/package.json', 'apps/web/next.config.mjs',
  'scripts/run-app.mjs', 'scripts/runtime-environment.cjs', 'scripts/plugin-launch-policy.mjs', 'scripts/port-availability.mjs',
  'ops/ai-itrade-release/entrypoint.mjs']) copy(path);
for (const path of runtimePolicyFiles) copy(path);
copy('apps/api/dist', path => !/\.(?:test|spec)\.(?:js(?:\.map)?|d\.ts)$/.test(path));
copy('apps/web/.next', path => !relative(resolve('apps/web/.next'), path).split('/').includes('cache'));
for (const entry of readdirSync('packages', { withFileTypes: true }).filter(value => value.isDirectory() && !value.name.startsWith('._'))) {
  copy('packages/' + entry.name + '/package.json'); copy('packages/' + entry.name + '/dist');
}
for (const path of ['LICENSE', 'LICENSE.md', 'NOTICE', 'docs/governance/SOURCE_PROVENANCE.md']) if (existsSync(path)) copy(path);
for (const path of ['.git', '.env', '.env.local', '.local-data', '.artifacts', 'apps/api/src', 'apps/web/app'])
  assert.equal(existsSync(resolve(destination, path)), false, 'Private or first-party source included: ' + path);
const fileDigest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const metadata = { contract: 'ai-itrade.runtime/v1', sourceSha, builtAt: new Date().toISOString(),
  platform: process.platform, architecture: process.arch, node: process.version,
  buildId: readFileSync('apps/web/.next/BUILD_ID', 'utf8').trim(),
  lockSha256: fileDigest('pnpm-lock.yaml'), apiEntrySha256: fileDigest('apps/api/dist/main.js'),
  firstPartySourcesIncluded: false, privateEnvironmentIncluded: false };
assert.ok(statSync(resolve(destination, 'apps/api/dist/main.js')).size > 0);
writeFileSync(resolve(destination, 'RELEASE.json'), JSON.stringify(metadata, null, 2) + '\n');
console.log(JSON.stringify(metadata));
