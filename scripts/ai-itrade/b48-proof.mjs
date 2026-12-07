// Validate the exact private acceptance receipts; never rerun paid AI or business creates.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { directory, loadTestState } from './test-config.mjs';
import { digest, openBundle } from './migration/format.mjs';
import { privateJsonRead, privateJsonWrite, privateRead } from './migration/private-io.mjs';

loadTestState();
const artifact = '.artifacts/itrade-test/B48/', work = resolve(directory, '../migrations/B48');
const http = await privateJsonRead(artifact + 'http.json');
assert.equal(http.status, 'PASS'); assert.ok(http.checks.length >= 6 && http.checks.every(check => check.pass));
assert.equal(http.newModelRequests, 0); assert.deepEqual(http.first.mappings, http.repeat.mappings);
// Import contract/private IO did not change after the original HTTP loss/denial tests.
// The later safe JSON diagnostic change is covered by current transport tests and CLI repeat.
for (const name of ['format.mjs', 'import.mjs', 'private-io.mjs']) assert.equal(digest(await readFile('scripts/ai-itrade/migration/' + name)), http.sourceHashes[name]);
const currentHashes = await privateJsonRead(artifact + 'actual-repeat-source-hashes.json');
for (const [name, hash] of Object.entries(currentHashes)) assert.equal(digest(await readFile('scripts/ai-itrade/migration/' + name)), hash);
const manifest = await privateJsonRead(resolve(work, 'local-business-current/manifest.json'));
const packagePath = resolve(work, 'local-business-current', manifest.packageFile), keyPath = resolve(work, 'local-business-current', manifest.keyFile);
const encrypted = await privateRead(packagePath), bundle = openBundle(encrypted, await privateRead(keyPath));
assert.equal(digest(encrypted), manifest.encryptedSha256); assert.equal(bundle.packageId, manifest.packageId);
assert.deepEqual(bundle.completeness.counts, { marketing: 2, trade: 2, knowledge: 48, catalog: 9, archives: 11 });
assert.equal(bundle.source.synthetic, true); assert.equal(bundle.assets.length, 3);
const extracted = await privateJsonRead(resolve(work, 'extracted-current/index.json'));
for (const asset of bundle.assets) {
  const file = extracted.files.find(file => file.key === asset.key); assert.ok(file);
  assert.equal(digest(await privateRead(resolve(work, 'extracted-current', file.file))), asset.sha256);
}
const historyManifest = await privateJsonRead(resolve(work, 'local-business-history/manifest.json'));
const historyBytes = await privateRead(resolve(work, 'local-business-history', historyManifest.packageFile));
const history = openBundle(historyBytes, await privateRead(resolve(work, 'local-business-history', historyManifest.keyFile)));
assert.equal(digest(historyBytes), historyManifest.encryptedSha256);
assert.deepEqual(history.completeness.counts, { marketing: 2, trade: 2, knowledge: 48, catalog: 9, archives: 86 });
assert.equal(history.assets.length, 4);
const historyPlan = await privateJsonRead(resolve(work, 'history-plan.json'));
assert.equal(historyPlan.packageId, history.packageId);
const first = await privateJsonRead(artifact + 'actual-apply.json'), repeat = await privateJsonRead(artifact + 'actual-repeat.json');
assert.equal(first.status, 'COMPLETE'); assert.equal(repeat.status, 'COMPLETE');
assert.equal(first.packageId, bundle.packageId); assert.deepEqual(first.mappings, repeat.mappings);
assert.deepEqual(first.counts, { uploads: 2, marketing: 2, trade: 2, knowledge: 48, catalog: 9, archives: 74 });
assert.equal(Object.keys(first.mappings).length, 137);
const preservation = await privateJsonRead(artifact + 'preservation.json');
assert.equal(preservation.status, 'PASS'); assert.equal(preservation.originalTablesPreserved, 17);
assert.equal(preservation.originalModelRequests, 79); assert.equal(preservation.newModelRequests, 0); assert.equal(preservation.billingPreserved, true);
// Exactly sample + controlled loss + selected current package: repeat added no duplicates.
for (const [name, count] of Object.entries({ ai_itrade_marketing_task: 6, ai_itrade_trade_document: 5, ai_knowledge_document: 147, ai_itrade_industry_batch: 18, ai_itrade_industry_row: 18 })) assert.equal(preservation.additions[name], count);
const delivery = await privateJsonRead(resolve(work, 'delivery-final/delivery-manifest.json'));
assert.equal(delivery.actualBusinessDataIncluded, false); assert.equal(delivery.files, 18);
assert.equal(digest(await privateRead(delivery.archive)), delivery.sha256);
for (const [name, hash] of Object.entries(delivery.hashes)) assert.equal(digest(await readFile('scripts/ai-itrade/migration/' + name)), hash);
const portable = await privateJsonRead(artifact + 'portable.json');
assert.equal(portable.status, 'PASS'); assert.equal(portable.tests, 68); assert.equal(portable.toolkitSha256, delivery.sha256);
for (const path of [packagePath, keyPath, delivery.archive, resolve(work, 'actual-journal.json')]) execFileSync('git', ['check-ignore', '--quiet', '--', path]);
const result = { status: 'PASS', syntheticExampleOperations: 40, selectedActualOperations: 137, repeatCreatedBusinessRecords: 0,
  originalTablesPreserved: 17, originalModelRequests: 79, newModelRequests: 0, packageId: bundle.packageId,
  encryptedSha256: manifest.encryptedSha256, toolkitSha256: delivery.sha256, portableTests: 68, cloudDeploymentPerformed: false };
result.historyPackageId = history.packageId; result.historyArchives = 86; result.historyFiles = 4;
await privateJsonWrite(artifact + 'proof.json', result, { replace: true }); console.log(JSON.stringify(result));
