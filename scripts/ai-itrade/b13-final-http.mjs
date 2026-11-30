// Focused read-back after serial integration; no new model execution or business mutations.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), enterpriseId = h.fixture.enterprises[0].id, qs = '?enterpriseId=' + enterpriseId;
const news = JSON.parse(readFileSync(resolve(h.directory, 'B13-news-fixtures.json'), 'utf8'));
const sharing = JSON.parse(readFileSync(resolve(h.directory, 'B13-sharing-reference.json'), 'utf8'));
const n = '/client/plugins/ai-itrade/trade-news', s = '/client/plugins/ai-itrade/knowledge-sharing', d = '/plugins/ai-itrade/admin/model-operations/runs';
const checks = [], pass = name => checks.push({ name, status: 'PASS' }); let stage = 'ready';
try {
  await h.anonymous('ready', '/ready', 200); await h.login(0); await h.login(2);
  stage = 'news-original-three-runs-exact-source-and-authorized-export';
  for (const [index, sample] of news.samples.entries()) {
    const detail = (await h.client(0, 'news_detail_' + index, n + '/questions/' + sample.questionId + qs, 200)).data;
    assert.equal(detail.question.status, 'answered'); assert.equal(detail.source.sourceDocumentId, sample.documentId);
    const source = (await h.client(0, 'news_source_' + index, n + '/questions/' + sample.questionId + '/source' + qs, 200)).data;
    for (const location of source.original.locations) assert.equal(source.original.content.slice(location.start, location.end), location.text);
    const exported = (await h.client(0, 'news_export_' + index, n + '/questions/' + sample.questionId + '/export' + qs, 200)).data;
    assert.equal(exported.format, 'ai-itrade-trade-news/v1');
    const { rows } = await h.sql(`SELECT r.status,q.ai_run_id,q.trace_id FROM ai_knowledge_question q JOIN ai_agent_run r ON r.id=q.ai_run_id
      WHERE q.id=$1 AND r.project_id=$2 AND r.workspace_id=q.workspace_id AND r.member_id=q.member_id`, [sample.questionId, h.projectId]);
    assert.deepEqual(rows, [{ status: 'succeeded', ai_run_id: sample.runId, trace_id: sample.traceId }]);
  }
  await h.anonymous('news_anonymous', n + '/sources' + qs, 401);
  await h.client(2, 'news_other_author', n + '/questions/' + news.samples[0].questionId + qs, 404); pass(stage);
  stage = 'shared-live-publication-and-query-only-member';
  const directory = (await h.client(2, 'shared_directory', s + '/published' + qs + '&page=1&pageSize=20', 200)).data;
  assert.equal(directory.page, 1); assert.equal(directory.pageSize, 20); assert.ok(directory.items.some(item => item.documentId === sharing.documentId));
  const nextDirectory = (await h.client(2, 'shared_directory_next', s + '/published' + qs + '&page=2&pageSize=20', 200)).data;
  assert.equal(nextDirectory.page, 2); assert.equal(nextDirectory.total, directory.total);
  const result = (await h.client(2, 'shared_evidence', s + '/query', 201, { method: 'POST', body: { enterpriseId, query: sharing.query } })).data;
  assert.equal(result.result, 'EVIDENCE_FOUND');
  const citation = result.citations.find(item => item.documentId === sharing.documentId); assert.ok(citation);
  const source = (await h.client(2, 'shared_source', s + '/publications/' + citation.publicationId + '/source' + qs + '&query=' + encodeURIComponent(sharing.query), 200)).data;
  assert.equal(source.sourceDigest, citation.sourceDigest); assert.equal(source.sourceRevision, citation.sourceRevision);
  for (const location of source.locations) assert.equal(source.content.slice(location.start, location.end), location.text);
  await h.anonymous('shared_anonymous', s + '/published' + qs, 401);
  await h.client(2, 'shared_private_bypass', '/client/plugins/ai-itrade/enterprise-knowledge/documents/' + sharing.documentId + qs, [403, 404]); pass(stage);
  stage = 'admin-original-project-runs-trace-source-grant-and-redacted-export';
  const list = (await h.admin('model_list', d + '?pageSize=100', 200)).data;
  const { rows: counts } = await h.sql('SELECT count(*)::int AS total FROM ai_agent_run WHERE project_id=$1', [h.projectId]); assert.equal(list.total, counts[0].total);
  const detail = (await h.admin('model_detail', d + '/b199c370-7058-47dc-9306-450c71171953', 200)).data;
  assert.equal(detail.sourceStatus, 'available'); assert.ok(detail.source); assert.ok(detail.traces.length);
  const exported = (await h.admin('model_export', d + '/' + detail.runId + '/export', 200)).data;
  assert.equal(exported.format, 'ai-itrade.run-metadata.v1'); assert.equal(exported.redacted, true);
  const rejectSecrets = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) { assert.doesNotMatch(key, /^(?:input|output|prompt|snapshot|authorization|password|apiKey|secret)$/i); rejectSecrets(child); }
  };
  rejectSecrets(exported);
  for (const trace of detail.traces) if (trace.costSource === 'unreported') assert.equal(trace.costAmountNanos, null);
  await h.anonymous('model_anonymous', d, 401); await h.client(0, 'model_client_identity', d, 401); pass(stage);
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
const status = checks.length === 3 && checks.every(check => check.status === 'PASS') ? 'PASS' : 'FAIL';
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B13-final-http.json'), JSON.stringify({ status, checkedAt: new Date().toISOString(), checks,
  requests: h.requests, inferenceRequests: 0, businessMutations: 0, originalReadAndQueryAudit: true }, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status, requests: h.requests.length, inferenceRequests: 0, stage }));
