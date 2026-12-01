import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const json = name => JSON.parse(readFileSync('.artifacts/itrade-test/' + name + '.json', 'utf8'));
const search = json('B18-search-http'), evidence = json('B18-evidence-http'), audit = json('B18-audit-http'), model = json('B18-model-accounting');
for (const report of [search, evidence, audit]) {
  assert.equal(report.status, 'PASS'); assert.ok(report.requests.length >= 30);
  assert.ok(report.checks.every(c => c.status === 'PASS' && c.evidence === 'LIVE_HTTP'));
}
for (const report of [evidence, audit]) {
  assert.equal(report.temporaryStatesExactlyRestored, true); assert.equal(report.temporaryFaultsRemoved, true);
  assert.equal(report.newModelRequests, 0);
}
assert.equal(search.modelRequests, 0);
assert.equal(model.status, 'PASS'); assert.equal(model.newRuns, 0); assert.equal(model.newModelRequests, 0);
assert.equal(model.newFeesNanos, '0'); assert.equal(model.budget.cumulativeSlots, 42); assert.equal(model.configuredRequestLimit, 44);
assert.equal(model.originalHistoryUnknownAndReservationsPreserved, true);
assert.equal(json('B18-admin-fixtures').enterpriseGrantsModified, 0);
assert.deepEqual(json('B18-audit-menu').changes, []);
if (process.argv.includes('--native')) {
  const native = json('B18-native-core'); assert.equal(native.status, 'PASS');
  for (const id of ['business-search', 'trade-pdf-evidence', 'enterprise-business-audit']) assert.ok(native.checks.some(c => c.id === id && c.status === 'PASS' && c.evidence === 'REAL_NATIVE_UI'));
}
console.log(JSON.stringify({ status: 'PASS', realHttpRequests: search.requests.length + evidence.requests.length + audit.requests.length,
  native: process.argv.includes('--native') ? 'REAL_NATIVE_UI' : 'SEPARATE_REQUIRED', newModelCalls: 0, finalCleanSameHeadSeal: 'SEPARATE_REQUIRED', supplierBill: model.supplierBill }));
