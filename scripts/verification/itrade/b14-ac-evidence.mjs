// Readback only. It never repeats supplier calls, authentication or test writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
for (const name of ['shared', 'trade-collaboration', 'security']) {
  const e = JSON.parse(readFileSync('.artifacts/itrade-test/B14-' + name + '-http.json', 'utf8'));
  assert.equal(e.status, 'PASS'); assert.equal(e.realHttp, true); assert.ok(e.requests.length > 0);
  assert.ok(e.requests.every(request => request.pass));
  if (name === 'shared') { assert.equal(e.actualRuns.length, 2); assert.ok(e.actualRuns.every(run => run.status === 'succeeded' && run.run_id && run.trace_id)); }
}
console.log(JSON.stringify({ status: 'PASS', scope: 'A/C current HTTP evidence readback', nativeAcceptance: 'SEPARATE', pdfAcceptance: 'PENDING', inferenceRequests: 0 }));
