// Root-only read/export acceptance over the original owners. No creates, refreshes or model calls.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const h = await createB9TestHttp(); await h.login(0); await h.login(5);
const id = h.fixture.enterprises[0].id, qs = '?enterpriseId=' + id, checks = [];
const base = '/client/plugins/ai-itrade/business-overview';
await h.anonymous('b25_anon_metrics', base + qs + '&days=30&v=2', 401);
await h.client(5, 'b25_foreign_metrics', base + qs + '&days=30&v=2', 403);
for (const days of [7, 30, 90]) {
  const overview = (await h.client(0, 'b25_metrics_' + days, base + qs + '&v=2&days=' + days, 200)).data;
  assert.equal(overview.metrics.length, 8); assert.equal(overview.days, days); assert.equal(overview.schemaVersion, 2);
  for (const metric of overview.metrics) {
    if (metric.status !== 'ready') { assert.equal(metric.value, null); continue; }
    const details = (await h.client(0, 'b25_' + days + '_' + metric.id.replaceAll('-', '_'), base + '/' + metric.id + qs
      + '&v=2&days=' + days + '&asOf=' + encodeURIComponent(overview.asOf) + '&page=1&pageSize=20', 200)).data;
    assert.equal(details.total, metric.value); assert.equal(details.asOf, overview.asOf);
    assert.equal(details.items.length, Math.min(20, details.total)); assert.equal(new Set(details.items.map(r => r.id)).size, details.items.length);
  }
  checks.push({ name: 'actual-eight-metrics-detail-total-range-' + days, status: 'PASS' });
}
const questions = '/client/plugins/ai-itrade/business-questions';
await h.anonymous('b25_anon_history', questions + qs + '&page=1&pageSize=20', 401);
await h.client(5, 'b25_foreign_history', questions + qs + '&page=1&pageSize=20', 403);
const history = (await h.client(0, 'b25_saved_history', questions + qs + '&page=1&pageSize=20', 200)).data;
const row = history.items.find(row => row.status === 'succeeded'); assert.ok(row, 'A saved successful Run is required; never generate one from this tool');
const detail = (await h.client(0, 'b25_saved_answer', questions + '/' + row.id + qs, 200)).data;
assert.ok(detail.answer?.summary && detail.question.runId && detail.question.traceId);
const file = await h.client(0, 'b25_saved_export', questions + '/' + row.id + '/export' + qs, 200, { bytes: true });
assert.match(file.response.headers.get('content-type'), /^application\/json/);
const exported = JSON.parse(file.buffer.toString('utf8')); assert.equal(exported.question.id, row.id); assert.equal(exported.question.runId, detail.question.runId);
checks.push({ name: 'original-saved-answer-run-trace-and-authorized-JSON', status: 'PASS', questionId: row.id });
const result = { status: 'PASS', at: new Date().toISOString(), checks, requests: h.requests, newModelRequests: 0, newBusinessWrites: 0,
  reusedOriginalOwners: true, historyTotal: history.total, savedQuestionId: row.id };
writeFileSync('.artifacts/itrade-test/B25-http.json', JSON.stringify(result, null, 2), { mode: 0o600 }); console.log(JSON.stringify({ status: 'PASS', checks }));
