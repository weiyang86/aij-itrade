// Re-read this batch's actual evidence without replaying mutations, logins or paid model calls.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory } from '../../ai-itrade/test-config.mjs';
const startedAt = Date.parse('2026-11-30T01:35:01Z'), artifacts = resolve(root, '.artifacts/itrade-test');
function read(base, name) { const path = resolve(base, name); assert.ok(statSync(path).mtimeMs >= startedAt); return JSON.parse(readFileSync(path, 'utf8')); }
const evidence = [];
for (const name of ['B13-sharing-http.json', 'B13-access-http.json', 'B13-boundaries-http.json', 'B13-source-lifecycle-http.json', 'B13-final-http.json', 'B13-original-regression.json']) {
  const value = read(artifacts, name); assert.equal(value.status, 'PASS'); assert.ok(value.requests.length > 0);
  assert.ok(value.requests.every(request => request.pass));
  assert.equal(value.inferenceRequests ?? value.modelRequests, 0); evidence.push({ file: name, requests: value.requests.length });
}
const fixtures = read(directory, 'B13-news-fixtures.json'); assert.equal(fixtures.action, 'questions'); assert.equal(fixtures.samples.length, 3);
for (const category of ['newspaper', 'industry', 'policy']) {
  const sample = fixtures.samples.find(sample => sample.category === category); assert.ok(sample?.questionId && sample.runId && sample.traceId);
  const saved = read(directory, 'B13-news-' + category + '.json'); assert.equal(saved.question.question.status, 'answered');
  assert.equal(saved.run.runId, sample.runId); assert.equal(saved.run.traceId, sample.traceId); assert.equal(saved.run.runStatus, 'succeeded');
  assert.equal(saved.question.question.citations.length, 1); assert.equal(saved.question.question.citations[0].documentId, sample.documentId);
}
const budget = read(artifacts, 'B13-model-accounting.json'); assert.equal(budget.status, 'PASS'); assert.equal(budget.budget.newSlots, 3);
assert.equal(budget.budget.hardLimitNanos, '1000000000'); assert.ok(BigInt(budget.budget.newChargedAndReservedNanos) <= 150000000n);
assert.equal(budget.inferenceRequestsByThisScript, 0); assert.equal(budget.traces.length, 3);
const newsExport = read(artifacts, 'B13-news-browser-export.json'), adminExport = read(artifacts, 'B13-admin-browser-export.json');
assert.equal(newsExport.format, 'ai-itrade-trade-news/v1'); assert.equal(adminExport.format, 'ai-itrade.run-metadata.v1'); assert.equal(adminExport.redacted, true);
const native = read(artifacts, 'B13-native-flows.json'); assert.equal(native.status, 'PASS'); assert.ok(native.checks.every(check => check.status === 'PASS'));
const directoryRead = JSON.parse(read(artifacts, 'B13-pagination-native.json').result.result);
assert.equal(directoryRead.url, 'http://127.0.0.1:4775/ai-itrade/knowledge-sharing');
assert.match(directoryRead.publishedText, /已发布 V4/); assert.match(directoryRead.publishedText, /共 1 条/); assert.deepEqual(directoryRead.errors, []);
console.log(JSON.stringify({ status: 'PASS', evidence, realQuestionCount: fixtures.samples.length, nativeChecks: native.checks.length,
  newModelSlots: budget.budget.newSlots, paidRequestsByThisCheck: 0, standaloneAcceptanceNotParentCompletion: true }));
