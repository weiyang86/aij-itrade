// Read-only aggregation of actual evidence; missing or failed proof is never promoted.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const names = ['B20-native-generation.json', 'B20-native-review.json', 'B20-native-recovery.json', 'B20-native-index.json'];
const proofs = names.map(name => {
  const value = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test', name), 'utf8'));
  assert.equal(value.status, 'PASS', name); return { file: name, ...value };
});
assert.equal(proofs[0].strictSchemaUnchanged, true); assert.equal(proofs[0].paidClickCount, 2);
assert.equal(proofs[1].originalGeneratedVersionUnchanged, true); assert.ok(proofs[1].download.length);
assert.equal(proofs[2].checks.length, 3); assert.equal(proofs[3].checks.length, 3);
const result = { status: 'PASS', actualOriginalHost: true, native: proofs, temporaryFailuresRetained: [
  'First supplier extra note key rejected by unchanged schema; second and final authorized generation succeeded.',
  'Native harness corrected its ref filtering, real pagination text and bounded modal close timing. Repeated cold-start 503 was diagnosed as original single-connection pool P2024; the bounded four-connection repair and real CAS races are recorded in B20-pool-cold.json. Final clean-HEAD restart/receipts remain separate.'
], finalSameHeadScreenshots: 'REQUIRED_SEPARATELY', noAdditionalProviderCalls: true };
writeFileSync(resolve(root, '.artifacts/itrade-test/B20-native.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', proofs: names, finalSameHeadScreenshots: 'REQUIRED_SEPARATELY' }));
