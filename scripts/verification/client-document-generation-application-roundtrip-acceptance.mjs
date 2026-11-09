import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--root-af237']);
assert.equal(process.env.AIJ_AF237_DIAGNOSTIC_GROUP, undefined, 'Diagnostic subsets cannot be final acceptance');
assert.equal(process.cwd(), '/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation');
const artifact = mkdtempSync('.artifacts/auto-ai-program-20261105/W26/AF237-live-');
const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(result.status, 0, 'AF237_PREFLIGHT_FAILED: ' + command); return result.stdout;
};
for (const name of ['capabilities', 'permissions']) {
  const text = run('/usr/local/bin/orca', ['computer', name, '--json']); writeFileSync(join(artifact, 'native-' + name + '.json'), text);
  const value = JSON.parse(text); assert.equal(value.ok, true);
  if (name === 'permissions') for (const id of ['accessibility', 'screenshots']) assert.equal(value.result.permissions.find(p => p.id === id)?.status, 'granted');
}
const code = "import plistlib,subprocess,json; r=plistlib.loads(subprocess.check_output(['/usr/sbin/ioreg','-n','Root','-d1','-a'])); rows=[]\ndef walk(v):\n if isinstance(v,dict):\n  if 'kCGSSessionOnConsoleKey' in v or 'CGSSessionScreenIsLocked' in v: rows.append(v)\n  for x in v.values(): walk(x)\n elif isinstance(v,list):\n  for x in v: walk(x)\nwalk(r); print(json.dumps({'consoleObserved':bool(rows),'screenLocked':any(v.get('CGSSessionScreenIsLocked') is True for v in rows)}))";
const desktopText = run('/usr/bin/python3', ['-c', code]); writeFileSync(join(artifact, 'native-desktop-state.json'), desktopText);
const desktop = JSON.parse(desktopText); assert.equal(desktop.consoleObserved, true); assert.equal(desktop.screenLocked, false, 'AF237_NATIVE_DESKTOP_LOCKED_UNLOCK_REQUIRED');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const source = JSON.parse(readFileSync('docs/planning/auto-ai-program-20261105/W26/AF-237-ROOT_SOURCES.json', 'utf8'));
const inputs = [...source.files, ...source.dependencyFiles].map(f => ({ path: f.path, sha256: hash(readFileSync(f.path)) }));
writeFileSync(join(artifact, 'inputs.json'), JSON.stringify(inputs, null, 2));
writeFileSync(join(artifact, 'build-id.txt'), readFileSync('apps/web/.next-af237/BUILD_ID'));
const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'scripts/verification/client-document-generation-application-roundtrip-live.test.mjs'], {
  env: { ...process.env, AIJ_AF237_ROOT_ACCEPTANCE: 'true', AIJ_AF237_ROOT_ARTIFACT: artifact }, encoding: 'utf8', timeout: 3700000, maxBuffer: 8 * 1024 * 1024
});
writeFileSync(join(artifact, 'actual.log'), (result.stdout ?? '') + '\n' + (result.stderr ?? ''));
assert.equal(result.status, 0, 'AF237_ACTUAL_ROUNDTRIP_FAILED: ' + artifact);
for (const pattern of [/# tests 1\b/, /# pass 1\b/, /# fail 0\b/, /# skipped 0\b/]) assert.match(result.stdout, pattern);
const proof = JSON.parse(readFileSync(join(artifact, 'proof.json'), 'utf8')), closed = JSON.parse(readFileSync(join(artifact, 'closed.json'), 'utf8'));
assert.equal(proof.status, 'PASS'); assert.equal(proof.mode, 'FULL'); assert.deepEqual(proof.groups, ['success', 'same', 'stale', 'unknown', 'privacy', 'save-recovery-and-cas']);
assert.equal(proof.originalPublicComposerRefusals, 'PASS_MIDDLE_NO_NEWLINE_INVALID_OUTPUT_UNICODE_UTF8_LIMIT');
assert.equal(closed.status, 'CLOSED'); assert.deepEqual(closed.resources, { applicationPools: 0, ownedSockets: 0, providerClosed: true, environmentRestored: true });
const ledger = JSON.parse(readFileSync(join(artifact, 'driver-ledger.json'), 'utf8'));
for (const change of ledger.fixtureLedger) { assert.equal(change.owner, 'ORIGINAL_PUBLIC_DOCUMENTS_SDK_AND_API_OUTSIDE_UI_RELAY'); assert.equal(change.resultRevision, change.expectedRevision + 1); assert.equal(change.versionDelta, 1); }
for (const reason of ['HELD_SOURCE_CHANGE', 'CAS_COMPETITOR_AFTER_REAL_PARENT_DRAFT_CALLBACK']) assert.ok(ledger.fixtureLedger.some(x => x.reason === reason));
const privacy = ledger.events.filter(x => x.kind?.startsWith('privacy-') && x.originalOwnerRamCleared);
assert.equal(privacy.length, 9); for (const mode of ['blur', 'hidden', 'unmount']) assert.equal(privacy.filter(x => x.mode === mode).length, 3);
for (const f of inputs) assert.equal(hash(readFileSync(f.path)), f.sha256, f.path);
writeFileSync(join(artifact, 'receipt.json'), JSON.stringify({ task: 'AF-237', status: 'PASS', artifact, actualBusinessTests: 1, groups: proof.groups,
  nativePrivacyCases: 9, originalOwnerDomAndRam: true, originalDocumentMutationsLedgerVerified: true, ownedResourcesClosed: true, ownerAcceptance: 'PENDING' }, null, 2));
console.log(JSON.stringify({ task: 'AF-237', status: 'PASS', artifact, groups: proof.groups, nativePrivacyCases: 9, ownerAcceptance: 'PENDING' }));
