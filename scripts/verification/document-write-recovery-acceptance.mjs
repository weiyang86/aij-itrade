// Root AF239's bounded actual repair proof. It never claims the full AF240 matrix.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

assert.equal(process.argv.length, 3);
assert.ok(['--root-af239', '--check-api'].includes(process.argv[2]));
const read = path => JSON.parse(readFileSync(path, 'utf8')), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = 'docs/planning/auto-ai-program-20261105/W27/AF-239-ROOT_SOURCES.json';
const sourceBytes = readFileSync(manifest), source = JSON.parse(sourceBytes);
const inputs = [...source.files, ...source.dependencyFiles].map(f => ({ path: f.path, sha256: hash(readFileSync(f.path)) }));
for (const f of [...source.files, ...source.dependencyFiles]) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
if (process.argv[2] === '--check-api') {
  const receipt = read(source.originalApiRegressionReceipt);
  assert.equal(receipt.status, 'PASS'); assert.equal(receipt.actualGroups, 3); assert.equal(receipt.allOwnedResourcesClosed, true);
  for (const f of read(source.originalApiRegressionReceipt.replace(/receipt\.json$/, 'inputs.json'))) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
  const proof = read(join(receipt.artifact, 'proof.json')); assert.equal(proof.status, 'PASS'); assert.equal(proof.cases.length, 3);
  console.log(JSON.stringify({ task: 'AF-239', status: 'PASS', currentOriginalApiGroups: 3, receipt: source.originalApiRegressionReceipt }));
} else {
  // The parent registered runner enforces uniqueWriter and sanitizes child env.
  // Keep its isolation intact; the fixed root-only argv and frozen source task
  // identify this child rather than expecting a stripped parent variable.
  assert.equal(source.task, 'AF-239');
  const artifact = mkdtempSync('.artifacts/auto-ai-program-20261105/W27/AF239-native-');
  for (const name of ['capabilities', 'permissions']) {
    const result = spawnSync('/usr/local/bin/orca', ['computer', name, '--json'], { encoding: 'utf8', timeout: 45000 });
    assert.equal(result.status, 0); writeFileSync(join(artifact, name + '.json'), result.stdout);
    const value = JSON.parse(result.stdout); assert.equal(value.ok, true);
    if (name === 'permissions') for (const id of ['accessibility', 'screenshots']) assert.equal(value.result.permissions.find(p => p.id === id)?.status, 'granted');
  }
  const desktopCode = "import plistlib,subprocess,json; r=plistlib.loads(subprocess.check_output(['/usr/sbin/ioreg','-n','Root','-d1','-a'])); rows=[]\ndef walk(v):\n if isinstance(v,dict):\n  if 'kCGSSessionOnConsoleKey' in v or 'CGSSessionScreenIsLocked' in v: rows.append(v)\n  for x in v.values(): walk(x)\n elif isinstance(v,list):\n  for x in v: walk(x)\nwalk(r); print(json.dumps({'consoleObserved':bool(rows),'screenLocked':any(v.get('CGSSessionScreenIsLocked') is True for v in rows)}))";
  const desktop = spawnSync('/usr/bin/python3', ['-c', desktopCode], { encoding: 'utf8', timeout: 15000 });
  assert.equal(desktop.status, 0); writeFileSync(join(artifact, 'desktop-state.json'), desktop.stdout);
  const state = JSON.parse(desktop.stdout); assert.equal(state.consoleObserved, true); assert.equal(state.screenLocked, false);
  const actual = mkdtempSync('.artifacts/auto-ai-program-20261105/W26/AF237-live-');
  const buildId = readFileSync('apps/web/.next-af237/BUILD_ID', 'utf8').trim();
  writeFileSync(join(artifact, 'inputs.json'), JSON.stringify(inputs, null, 2));
  writeFileSync(join(artifact, 'build-id.txt'), buildId);
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'scripts/verification/client-document-generation-application-roundtrip-live.test.mjs'], {
    env: { ...process.env, AIJ_AF237_ROOT_ACCEPTANCE: 'true', AIJ_AF237_ROOT_ARTIFACT: actual,
      AIJ_AF237_DIAGNOSTIC_GROUP: 'unknown', AIJ_AF239_EXPLICIT_UNKNOWN_ACK: 'true' },
    encoding: 'utf8', timeout: 840000, maxBuffer: 8 * 1024 * 1024
  });
  writeFileSync(join(artifact, 'actual.log'), (result.stdout ?? '') + '\n' + (result.stderr ?? ''));
  assert.equal(result.status, 0, 'AF239_TARGET_NATIVE_UNKNOWN_FAILED: ' + actual);
  for (const pattern of [/# tests 1\b/, /# pass 1\b/, /# fail 0\b/, /# skipped 0\b/]) assert.match(result.stdout, pattern);
  const proof = read(join(actual, 'proof.json')), closed = read(join(actual, 'closed.json'));
  assert.equal(proof.status, 'DIAGNOSTIC_ONLY_PASS'); assert.equal(proof.mode, 'DIAGNOSTIC_ONLY');
  assert.deepEqual(proof.groups, ['unknown']); assert.equal(proof.targetedOriginalReadThenExplicitAckWithoutReplay, true);
  assert.equal(closed.status, 'CLOSED'); assert.deepEqual(closed.resources, { applicationPools: 0, ownedSockets: 0, providerClosed: true, environmentRestored: true });
  const ledger = read(join(actual, 'driver-ledger.json')), traffic = read(join(actual, 'host-closed.json'));
  const save = ledger.events.find(e => e.action === 'prepare' && e.kind === 'unknown-save'); assert.ok(save);
  const patches = traffic.traffic.filter(e => e.method === 'PATCH' && e.path === '/api/client/documents/' + save.documentId);
  assert.equal(patches.length, 1); assert.equal(patches[0].status, 200); assert.equal(patches[0].lostAfterCommit, true);
  for (const mode of ['blur', 'hidden', 'unmount']) {
    const event = ledger.events.find(e => e.mode === mode && e.kind.startsWith('unknown-'));
    assert.equal(event?.originalOwnerRamCleared, true); assert.equal(event.capturedOwnerState.recovery, true);
  }
  assert.equal(traffic.closed, true); assert.equal(traffic.sockets, 0);
  for (const f of inputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
  assert.equal(hash(readFileSync(manifest)), hash(sourceBytes));
  assert.equal(readFileSync('apps/web/.next-af237/BUILD_ID', 'utf8').trim(), buildId);
  const receipt = { task: 'AF-239', status: 'PASS', artifact, actualArtifact: actual, buildId,
    sourceManifestSha256: hash(sourceBytes), targetedNativeUnknownCases: 3, originalReadAndExplicitAckNoReplay: true,
    exactlyOneCommittedSavePatch: true, originalOwnerRamCleared: true, ownedResourcesClosed: true,
    fullSixGroups: 'NOT_RUN_AF240', ownerAcceptance: 'PENDING' };
  writeFileSync(join(artifact, 'receipt.json'), JSON.stringify(receipt, null, 2));
  writeFileSync('.artifacts/auto-ai-program-20261105/W27/AF239-selected-native-proof.json', JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt));
}
