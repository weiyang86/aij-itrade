import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
const read = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + name), 'utf8'));
const regression = read('B11-final-regression.json'), smoke = read('IT-004-report.json');
assert.equal(regression.status, 'PASS'); assert.equal(regression.temporaryDisabled, false); assert.equal(regression.inferenceRequests, 0);
assert.equal(regression.requests.length, 20); assert.equal(regression.checks.length, 4);
assert.ok(regression.requests.every(row => row.pass)); assert.ok(regression.checks.every(row => row.status === 'PASS'));
assert.equal(smoke.status, 'PASS'); assert.equal(smoke.checks, 19);
assert.ok(smoke.results.every(row => row.pass));
const workers = read('B11-workers-at-close.json').result.workers;
const batch = ['ctx_2265447dc54f', 'ctx_27dfaad75848', 'ctx_430d1cd96b14', 'ctx_b7f401cba5a9',
  'ctx_1e9335ada290', 'ctx_cd356adfe2f7', 'ctx_7764eb2467ac', 'ctx_cd8e092c23ef'];
for (const id of batch) {
  const w = workers.find(row => row.dispatchId === id); assert.ok(w);
  assert.equal(w.state, 'succeeded'); assert.equal(w.liveness, 'exited'); assert.equal(w.terminalState, 'released');
}
console.log(JSON.stringify({ status: 'PASS', dualSmokeChecks: smoke.checks, finalRegressionRequests: regression.requests.length,
  batchWriters: batch.length, allStoppedReleased: true, finalCleanRuntimeAndScreens: 'MUST_CHECK_AFTER_FINAL_COMMIT',
  unresolvedLegacyHarnesses: 'AF118/119 target unset rejected before DB; old lifecycle source-loader stale dependency allowlist. Not claimed PASS.' }));
