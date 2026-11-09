import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
assert.ok(['--check-build', '--check-business', '--check-original-api'].includes(process.argv[2])); assert.equal(process.argv.length, 3);
const read = path => JSON.parse(readFileSync(path, 'utf8')), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const pointer = read('.artifacts/auto-ai-program-20261105/W26/AF237-selected-actual-proof.json'); assert.equal(pointer.status, 'PASS'); assert.equal(pointer.task, 'AF-237');
assert.match(pointer.measuredArtifact, /^\.artifacts\/auto-ai-program-20261105\/W26\/AF237-measured-[A-Za-z0-9]+$/);
assert.match(pointer.actualArtifact, /^\.artifacts\/auto-ai-program-20261105\/W26\/AF237-live-[A-Za-z0-9]+$/);
const manifest = 'docs/planning/auto-ai-program-20261105/W26/AF-237-ROOT_SOURCES.json'; assert.equal(hash(readFileSync(manifest)), pointer.sourceManifestSha256);
const source = read(manifest), inputs = read(join(pointer.measuredArtifact, 'inputs.json'));
assert.deepEqual(inputs.map(x => x.path).sort(), [...source.files, ...source.dependencyFiles].map(x => x.path).sort());
for (const f of inputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
for (const name of ['source-prerequisite', 'database-target', 'production-build', 'actual-six-groups']) assert.equal(read(join(pointer.measuredArtifact, name + '.json')).exitCode, 0, name);
assert.equal(readFileSync('apps/web/.next-af237/BUILD_ID', 'utf8').trim(), pointer.buildId);
assert.equal(readFileSync(join(pointer.actualArtifact, 'build-id.txt'), 'utf8').trim(), pointer.buildId);
if (process.argv[2] === '--check-business') {
  const receipt = read(join(pointer.actualArtifact, 'receipt.json')); assert.equal(receipt.status, 'PASS'); assert.equal(receipt.actualBusinessTests, 1); assert.equal(receipt.nativePrivacyCases, 9); assert.equal(receipt.ownedResourcesClosed, true);
  assert.deepEqual(receipt.groups, ['success', 'same', 'stale', 'unknown', 'privacy', 'save-recovery-and-cas']);
  const proof = read(join(pointer.actualArtifact, 'proof.json')); assert.equal(proof.status, 'PASS'); assert.deepEqual(proof.groups, receipt.groups);
  const closed = read(join(pointer.actualArtifact, 'closed.json')); assert.equal(closed.status, 'CLOSED'); assert.deepEqual(closed.resources, { applicationPools: 0, ownedSockets: 0, providerClosed: true, environmentRestored: true });
  const log = readFileSync(join(pointer.actualArtifact, 'actual.log'), 'utf8'); for (const p of [/# tests 1\b/, /# pass 1\b/, /# fail 0\b/, /# skipped 0\b/]) assert.match(log, p);
}
if (process.argv[2] === '--check-original-api') {
  const receiptPath = source.originalApiRegressionReceipt;
  assert.match(receiptPath, /^\.artifacts\/auto-ai-program-20261105\/W26\/AF235-acceptance-[A-Za-z0-9]+\/receipt.json$/);
  const receipt = read(receiptPath); assert.equal(receipt.status, 'PASS'); assert.equal(receipt.actualBusinessTests, 1); assert.equal(receipt.actualGroups, 3); assert.equal(receipt.allOwnedResourcesClosed, true);
  const regressionInputs = read(receiptPath.replace(/receipt\.json$/, 'inputs.json'));
  for (const f of regressionInputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
  const proof = read(join(receipt.artifact, 'proof.json')); assert.equal(proof.status, 'PASS'); assert.equal(proof.cases.length, 3);
  const closed = read(join(receipt.artifact, 'closed.json')); assert.deepEqual(closed, { status: 'CLOSED', applicationPools: 0, ownedSockets: 0, providerClosed: true, environmentRestored: true });
}
console.log(JSON.stringify({ task: 'AF-237', status: 'PASS', phase: process.argv[2], actualArtifact: pointer.actualArtifact, exactFinalInputs: true, freshMeasuredBuildAndExecution: true, ownerAcceptance: 'PENDING' }));
