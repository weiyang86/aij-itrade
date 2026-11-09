import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--root-af236']);
assert.equal(process.cwd(), '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
const artifact = mkdtempSync('.artifacts/auto-ai-program-20261105/W26/AF236-ui-');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const source = JSON.parse(readFileSync('docs/planning/auto-ai-program-20261105/W26/AF-236-ROOT_SOURCES.json', 'utf8'));
const inputs = source.files.map(f => ({ path: f.path, sha256: hash(readFileSync(f.path)) }));
writeFileSync(join(artifact, 'inputs.json'), JSON.stringify(inputs, null, 2));
writeFileSync(join(artifact, 'build-id.txt'), readFileSync('apps/web/.next-af236/BUILD_ID'));
const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'scripts/verification/client-document-generation-application-ui-live.test.mjs'], {
  env: { ...process.env, AIJ_AF236_ROOT_ACCEPTANCE: 'true', AIJ_AF236_ROOT_ARTIFACT: artifact }, encoding: 'utf8', timeout: 750000, maxBuffer: 6 * 1024 * 1024
});
writeFileSync(join(artifact, 'actual.log'), (result.stdout ?? '') + '\n' + (result.stderr ?? ''));
assert.equal(result.status, 0, 'AF236_REAL_UI_FAILED: ' + artifact);
for (const pattern of [/# tests 1\b/, /# pass 1\b/, /# fail 0\b/, /# skipped 0\b/]) assert.match(result.stdout, pattern);
const proof = JSON.parse(readFileSync(join(artifact, 'proof.json'), 'utf8')), closed = JSON.parse(readFileSync(join(artifact, 'closed.json'), 'utf8'));
assert.equal(proof.status, 'PASS'); assert.equal(proof.cases.length, 2); assert.equal(closed.status, 'CLOSED');
assert.deepEqual(closed.resources, { applicationPools: 0, ownedSockets: 0, providerClosed: true, environmentRestored: true });
for (const f of inputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
writeFileSync(join(artifact, 'receipt.json'), JSON.stringify({ task: 'AF-236', status: 'PASS', artifact, cases: proof.cases, actualBusinessTests: 1, desktopAnd390: true, ownedResourcesClosed: true, nativeFullMatrix: 'NOT_RUN_AF237', ownerAcceptance: 'PENDING' }, null, 2));
console.log(JSON.stringify({ task: 'AF-236', status: 'PASS', artifact, desktopAnd390: true, originalExplicitSave: true, ownerAcceptance: 'PENDING' }));
