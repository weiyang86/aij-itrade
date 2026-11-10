// Root-only real final execution and exact-input proof checks. The registered
// runner keeps its existing15min step ceiling; no historical proof is promoted.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

assert.equal(process.argv.length, 3);
const mode = process.argv[2]; assert.ok(['--run-business', '--check-build', '--check-business', '--check-api'].includes(mode));
const read = p => JSON.parse(readFileSync(p, 'utf8')), hash = b => createHash('sha256').update(b).digest('hex');
const folder = '.artifacts/auto-ai-program-20261105/W27';
const manifest = 'docs/planning/auto-ai-program-20261105/W27/AF-240-ROOT_SOURCES.json';
const sourceBytes = readFileSync(manifest), source = JSON.parse(sourceBytes), parent = read(source.parentManifest);
assert.equal(source.task, 'AF-240');
const currentInputs = [...source.files, ...source.dependencyFiles];
for (const f of currentInputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
const verifyCurrent = () => {
  for (const f of currentInputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
  assert.equal(hash(readFileSync(manifest)), hash(sourceBytes));
};
if (mode === '--run-business') {
  assert.equal(process.env.AIJ_VERIFY_WRITER, 'AF-240');
  const artifact = mkdtempSync(join(folder, 'AF240-measured-'));
  writeFileSync(join(artifact, 'inputs.json'), JSON.stringify(currentInputs, null, 2));
  const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|HOME|TMPDIR|TMP|TEMP|SystemRoot|WINDIR|CI|LANG|LC_ALL|TZ)$/i.test(key)));
  function run(name, command, args, timeout) {
    const result = spawnSync(command, args, { env: environment, encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 });
    writeFileSync(join(artifact, name + '.log'), (result.stdout ?? '') + '\n' + (result.stderr ?? ''));
    writeFileSync(join(artifact, name + '.json'), JSON.stringify({ command, args, exitCode: result.status, signal: result.signal, finishedAt: new Date().toISOString() }, null, 2));
    assert.equal(result.status, 0, 'AF240_MEASURED_' + name + '_FAILED: ' + artifact); return result.stdout;
  }
  const startedAt = new Date().toISOString();
  run('source-prerequisite', process.execPath, ['scripts/verification/document-generation-final-prerequisite.mjs'], 60000);
  const db = read(source.parentReport).prerequisites.find(s => s.id === 'test-database-target').command;
  run('database-target', db[0], db.slice(1), 60000);
  run('production-build', process.execPath, ['scripts/verification/web-build-isolated.mjs', 'AF-237'], 600000);
  const buildId = readFileSync('apps/web/.next-af237/BUILD_ID', 'utf8').trim();
  const output = run('actual-six-groups', process.execPath, ['scripts/verification/client-document-generation-application-roundtrip-acceptance.mjs', '--root-af237'], 3750000);
  const actual = output.trim().split('\n').map(line => { try { return JSON.parse(line); } catch { return null; } }).findLast(x => x?.task === 'AF-237' && x?.status === 'PASS'); assert.ok(actual);
  const receipt = read(join(actual.artifact, 'receipt.json')), proof = read(join(actual.artifact, 'proof.json'));
  assert.equal(proof.mode, 'FULL'); assert.equal(proof.status, 'PASS'); assert.equal(receipt.nativePrivacyCases, 9);
  const pages = read(join(actual.artifact, 'driver-ledger.json')).events.filter(e => e.action === 'ORIGINAL_DOCUMENT_LIST_NEXT_PAGE');
  assert.ok(pages.some(e => e.surface === 'NATIVE'), 'actual long matrix must exercise original native cursor pagination');
  const originals = read(join(actual.artifact, 'inputs.json'));
  for (const f of originals) assert.equal(currentInputs.find(own => own.path === f.path)?.sha256, f.sha256, f.path);
  verifyCurrent();
  const selected = { task: 'AF-240', status: 'PASS', measuredArtifact: artifact, actualArtifact: actual.artifact,
    buildId, sourceManifestSha256: hash(sourceBytes), exactFinalInputs: currentInputs.length,
    groups: receipt.groups, nativePrivacyCases: 9, originalCursorPageTransitions: pages.length, startedAt, finishedAt: new Date().toISOString(), ownerAcceptance: 'PENDING' };
  writeFileSync(join(artifact, 'receipt.json'), JSON.stringify(selected, null, 2));
  writeFileSync(join(folder, 'AF240-selected-actual-proof.json'), JSON.stringify(selected, null, 2));
  console.log(JSON.stringify(selected));
} else {
  const selected = read(join(folder, 'AF240-selected-actual-proof.json'));
  assert.equal(selected.task, 'AF-240'); assert.equal(selected.status, 'PASS');
  assert.equal(selected.sourceManifestSha256, hash(sourceBytes));
  assert.deepEqual(read(join(selected.measuredArtifact, 'inputs.json')), currentInputs);
  for (const name of ['source-prerequisite', 'database-target', 'production-build', 'actual-six-groups']) assert.equal(read(join(selected.measuredArtifact, name + '.json')).exitCode, 0);
  assert.equal(readFileSync('apps/web/.next-af237/BUILD_ID', 'utf8').trim(), selected.buildId);
  assert.equal(readFileSync(join(selected.actualArtifact, 'build-id.txt'), 'utf8').trim(), selected.buildId);
  const receipt = read(join(selected.actualArtifact, 'receipt.json')), proof = read(join(selected.actualArtifact, 'proof.json'));
  assert.equal(proof.status, 'PASS'); assert.equal(proof.mode, 'FULL'); assert.equal(receipt.ownedResourcesClosed, true);
  assert.equal(receipt.nativePrivacyCases, 9);
  assert.deepEqual(receipt.groups, ['success', 'same', 'stale', 'unknown', 'privacy', 'save-recovery-and-cas']);
  assert.deepEqual(proof.groups, receipt.groups);
  assert.ok(read(join(selected.actualArtifact, 'driver-ledger.json')).events.some(e => e.action === 'ORIGINAL_DOCUMENT_LIST_NEXT_PAGE' && e.surface === 'NATIVE'));
  assert.ok(selected.originalCursorPageTransitions > 0);
  assert.equal(read(join(selected.actualArtifact, 'closed.json')).status, 'CLOSED');
  if (mode === '--check-api') {
    const api = read(parent.originalApiRegressionReceipt); assert.equal(api.status, 'PASS'); assert.equal(api.actualGroups, 3); assert.equal(api.allOwnedResourcesClosed, true);
    for (const f of read(parent.originalApiRegressionReceipt.replace(/receipt\.json$/, 'inputs.json'))) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
  }
  verifyCurrent();
  console.log(JSON.stringify({ task: 'AF-240', status: 'PASS', phase: mode, actualArtifact: selected.actualArtifact,
    exactFinalInputs: currentInputs.length, nativePrivacyCases: 9, ownerAcceptance: 'PENDING' }));
}
