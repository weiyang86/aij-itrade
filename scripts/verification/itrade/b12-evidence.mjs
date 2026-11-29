// Re-read current evidence; never replay business writes, authentication or paid inference.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['business']);
const evidence = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B12-business-http.json'), 'utf8'));
assert.equal(evidence.status, 'PASS'); assert.equal(evidence.newModelRequests, 0);
assert.ok(evidence.requests.length > 100 && evidence.requests.every(row => row.pass));
assert.equal(evidence.counts.length, 9);
for (const row of evidence.counts) {
  assert.equal(row.metrics.length, 8); assert.equal(row.allEightDetailsMatched, true); assert.equal(row.newMetricsIndependentSqlMatched, true);
}
assert.ok(evidence.checks.every(row => row.status === 'PASS'));
assert.ok(Object.keys(evidence.sourceHashes).length > 25);
for (const [file, hash] of Object.entries(evidence.sourceHashes)) {
  assert.match(file, /^apps\/(api\/src\/plugins\/ai-itrade|web\/app\/ai-itrade)\//);
  assert.equal(createHash('sha256').update(readFileSync(resolve(root, file))).digest('hex'), hash, 'Tested business source changed: ' + file);
}
assert.ok(evidence.cleanup.some(row => row.status === 'RESTORED'));
console.log(JSON.stringify({ status: 'PASS', layer: 'real HTTP, original SQL and audit, code integration evidence',
  requests: evidence.requests.length, windowsAndScopes: evidence.counts.length, nativeAcceptance: 'SEPARATE', modelRequests: 0 }));
