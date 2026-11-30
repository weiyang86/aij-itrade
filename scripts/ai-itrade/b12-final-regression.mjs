// Focused original-owner regression. No generated output, new credentials, fixtures or paid requests.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], checks = [];
const base = '/client/plugins/ai-itrade', query = '?enterpriseId=' + a.id;
let stage = 'preflight';
try {
  await h.login(0); await h.login(2);
  stage = 'actual-success-and-denied-task-export-headers';
  const exported = await h.client(0, 'authorized_task_export', base + '/marketing-tasks/f2efae22-c5cf-493e-96e1-b225222e0556/export' + query, 200);
  assert.equal(exported.data.format, 'ai-itrade-marketing-task/v1');
  assert.match(exported.response.headers.get('content-disposition'), /^attachment; filename="marketing-task\.json"$/);
  await h.client(2, 'denied_task_export', base + '/marketing-tasks/f2efae22-c5cf-493e-96e1-b225222e0556/export' + query, 403);
  checks.push({ name: stage, status: 'PASS' });
  stage = 'v1-six-and-v2-eight-current-owner';
  const v2 = (await h.client(0, 'current_eight', base + '/business-overview' + query + '&v=2&days=30', 200)).data;
  const v1 = (await h.client(0, 'current_six', base + '/business-overview' + query + '&days=30&asOf=' + encodeURIComponent(v2.asOf), 200)).data;
  assert.equal(v2.metrics.length, 8); assert.equal(v1.metrics.length, 6); assert.deepEqual(v2.metrics.slice(0, 6), v1.metrics);
  checks.push({ name: stage, status: 'PASS' });
  stage = 'original-business-personal-file-and-question-read-paths';
  for (const [name, path] of [['trade_list', base + '/trade-documents' + query + '&page=1&pageSize=20'],
    ['campaign_list', base + '/campaigns' + query + '&page=1&pageSize=20'], ['lead_list', base + '/leads' + query + '&page=1&pageSize=20'],
    ['question_history', base + '/business-questions' + query + '&page=1&pageSize=20'], ['personal_files', '/client/files?page=1&pageSize=20']]) {
    await h.client(0, name, path, 200);
  }
  checks.push({ name: stage, status: 'PASS' });
  const { rows: assignment } = await h.sql('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1', ['f2efae22-c5cf-493e-96e1-b225222e0556']);
  assert.equal(assignment.length, 0);
  const { rows: triggers } = await h.sql("SELECT 1 FROM pg_proc WHERE proname LIKE 'b12_acceptance_%'"); assert.equal(triggers.length, 0);
  checks.push({ name: 'own-temporary-assignments-and-audit-fixtures-absent', status: 'PASS' });
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
const result = { status: checks.length === 4 && checks.every(row => row.status === 'PASS') ? 'PASS' : 'FAIL', checks, requests: h.requests,
  modelRequests: 0, inheritance: 'B11 unchanged identity/file/trade/knowledge histories retained; targeted reads replace repeated full suites' };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B12-final-regression.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, checks: checks.length, requests: h.requests.length, modelRequests: 0 }));
