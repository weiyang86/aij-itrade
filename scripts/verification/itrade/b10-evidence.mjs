// Read actual acceptance evidence only. No sessions, DB connection or inference.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read = file => JSON.parse(readFileSync('.artifacts/itrade-test/' + file, 'utf8'));
const cd = read('B10-cd-http.json'); assert.equal(cd.status, 'PASS'); assert.ok(cd.checks.length >= 54);
assert.equal(cd.newModelRequests, 0); assert.ok(cd.temporary.every(row => row.status === 'REMOVED'));
assert.deepEqual(cd.adminReportVersions, [1, 2, 3]); assert.ok(cd.marketing.restoredRevision >= 3);
const q = read('B10-questions-acceptance.json'); assert.equal(q.status, 'PASS'); assert.ok(q.checks.length >= 46);
assert.ok(q.requests.every(row => row.pass)); assert.equal(q.liveModels, false); assert.equal(q.newModelCallsExpected, 0);
for (const name of ['membership_revoked', 'assignment_revoked']) assert.ok(q.requests.some(row => row.name.startsWith(name) && row.status === 403));
assert.ok(q.checks.some(row => row.name.endsWith('_export_allowed'))); assert.ok(q.checks.some(row => row.name.endsWith('_export_denied')));
const usage = read('B10-model-accounting.json'); assert.equal(usage.status, 'PASS'); assert.equal(usage.budget.baselineSlots, 16);
assert.ok(usage.budget.newSlots <= 8 && usage.budget.cumulativeSlots <= 32); assert.ok(BigInt(usage.budget.hardLimitNanos) <= 1000000000n);
for (const id of ['q1', 'q2', 'q3', 'q4', 'q5']) {
  const real = read('B10-real-' + id + '.json'); assert.equal(real.status, 'PASS'); assert.equal(real.questionId, id); assert.ok(real.runId && real.traceId);
}
const pg = read('B10-db-invariants.json'); assert.equal(pg.status, 'PASS'); assert.equal(pg.checks.length, 3);
const legacy = read('B10-legacy-reports.json'); assert.equal(legacy.status, 'PASS'); assert.equal(legacy.v1.currentBytesUnchanged, true); assert.equal(legacy.v2.bytesUnchanged, true);
const native = read('B10-native-capture.json'); assert.equal(native.status, 'PASS'); assert.equal(native.shots.length, 6);
for (const shot of native.shots) { assert.ok(existsSync(shot.file)); assert.equal(shot.geometry.width, shot.width); assert.ok(shot.geometry.scrollWidth <= shot.width); }
assert.equal(native.inferenceCalls, 0);
console.log(JSON.stringify({ status: 'PASS', actualHttpRequests: cd.requests.length + cd.clientRequests.length + q.requests.length,
  fiveRealRuns: true, screenshots: 6, finalCleanHeadCaptureStillRequired: !native.clean, ownerAcceptance: 'OWNER_CHECK_PENDING' }));
