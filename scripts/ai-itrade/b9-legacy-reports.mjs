// Read-only real HTTP compatibility; no inference and no report rewrite.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp();
const path = resolve(h.root, '.artifacts/itrade-test');
execFileSync(process.execPath, ['scripts/verification/itrade/b9-report-compat.mjs', '--execute'], {
  cwd: h.root, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
const v1 = JSON.parse(readFileSync(resolve(path, 'B9-report-v1-compat.json'), 'utf8'));
assert.equal(v1.status, 'PASS');
const baseline = JSON.parse(readFileSync(resolve(path, 'B9-v2-report-baseline.json'), 'utf8'));
await h.login(1);
const source = '/client/plugins/ai-itrade/trade-documents/' + baseline.recordId + '/reports/' + baseline.reportId;
const result = await h.client(1, 'v2_export', source + '/export?enterpriseId=' + baseline.enterpriseId, 200, { bytes: true });
const hash = createHash('sha256').update(result.buffer).digest('hex');
assert.equal(hash, baseline.sha256);
const report = JSON.parse(result.buffer.toString('utf8')); assert.equal(report.formatVersion, 2);
const evidence = { status: 'PASS', v1, v2: { reportId: report.id, sha256: hash, baselineSha256: baseline.sha256, bytesUnchanged: true }, newModelRequests: 0 };
writeFileSync(resolve(path, 'B9-legacy-reports.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', versions: [1, 2], newModelRequests: 0 }));
