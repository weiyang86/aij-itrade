// Root-only original source lifecycle proof. Restore exact initial active state, retain real immutable version history.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0];
const ref = JSON.parse(readFileSync(resolve(h.directory, 'B13-sharing-reference.json'), 'utf8'));
const kb = '/client/plugins/ai-itrade/enterprise-knowledge/documents/' + ref.documentId, q = '?enterpriseId=' + a.id;
const source = '/client/plugins/ai-itrade/knowledge-sharing/publications/' + ref.publicationId + '/source' + q + '&query=' + encodeURIComponent(ref.query);
const rows = async (sql, args = []) => (await h.sql(sql, args)).rows;
let inactive, deleted, before, stage = 'preflight';
const cleanup = [];
try {
  await h.anonymous('ready', '/ready', 200); await h.login(0); await h.login(2);
  const initial = (await h.client(0, 'lifecycle_original_active', kb + q, 200)).data;
  assert.equal(initial.status, 'active'); assert.equal(initial.documentCode, ref.marker);
  const saved = (await h.client(2, 'lifecycle_published_before', source, 200)).data;
  stage = 'original-stop-and-preserved-immutable-version';
  inactive = (await h.client(0, 'lifecycle_stop_original_source', kb, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedUpdatedAt: initial.updatedAt, status: 'inactive' } })).data;
  await h.client(2, 'lifecycle_inactive_shared_source', source, 404);
  const hidden = (await h.client(2, 'lifecycle_inactive_shared_query', '/client/plugins/ai-itrade/knowledge-sharing/query', 201, {
    method: 'POST', body: { enterpriseId: a.id, query: ref.query } })).data;
  assert.equal(hidden.result, 'REFUSED');
  await h.client(0, 'lifecycle_inactive_shared_history', '/client/plugins/ai-itrade/knowledge-sharing/requests/' + ref.requestId + q, 404);
  const active = (await h.client(0, 'lifecycle_restore_pretest_active', kb, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedUpdatedAt: inactive.updatedAt, status: 'active' } })).data; inactive = undefined;
  assert.equal(active.content, initial.content);
  const restored = (await h.client(2, 'lifecycle_original_version_after_reactivation', source, 200)).data;
  assert.equal(restored.sourceRevision, saved.sourceRevision); assert.equal(restored.content, saved.content); assert.equal(restored.sourceDigest, saved.sourceDigest);
  cleanup.push('original-source-reactivated-through-original-versioned-owner');
  stage = 'exact-synthetic-soft-delete';
  [before] = await rows(`SELECT updated_at::text AS updated_at FROM ai_knowledge_document WHERE id=$1 AND document_code=$2
    AND application_code='ai-itrade' AND application_scope_id=$3 AND workspace_id=$4 AND created_by_member_id=$5
    AND status='active' AND deleted_at IS NULL`, [ref.documentId, ref.marker, a.id, a.workspaceId, h.actor(0).id]); assert.ok(before);
  const marker = new Date().toISOString();
  assert.equal((await h.sql('UPDATE ai_knowledge_document SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [ref.documentId, marker, before.updated_at])).rowCount, 1); deleted = marker;
  await h.client(2, 'lifecycle_deleted_shared_source', source, 404);
  await h.client(0, 'lifecycle_deleted_private_source', kb + q, 404);
  assert.equal((await h.client(2, 'lifecycle_deleted_shared_query', '/client/plugins/ai-itrade/knowledge-sharing/query', 201, {
    method: 'POST', body: { enterpriseId: a.id, query: ref.query } })).data.result, 'REFUSED');
  assert.equal((await h.sql('UPDATE ai_knowledge_document SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [ref.documentId, marker, before.updated_at])).rowCount, 1); deleted = undefined;
  await h.client(2, 'lifecycle_exact_delete_compensation', source, 200);
  cleanup.push('only-exact-new-synthetic-soft-delete-compensated');
  const audits = await rows("SELECT action,resource_id,request_summary FROM audit_log WHERE module='ai-itrade-knowledge-sharing' AND resource_id=$1 ORDER BY created_at", [ref.requestId]);
  for (const action of ['sharing-apply', 'sharing-decision', 'sharing-publish']) assert.ok(audits.some(row => row.action === 'enterprise-knowledge.' + action && row.request_summary.projectId === h.projectId && row.request_summary.enterpriseId === a.id));
  const record = { status: 'PASS', requests: h.requests, cleanup, sourceRevision: saved.sourceRevision, originalImmutableVersionPreserved: true,
    requestId: ref.requestId, publicationId: ref.publicationId, auditActions: audits.map(row => row.action), inferenceRequests: 0 };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B13-source-lifecycle-http.json'), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', requests: h.requests.length, cleanup, inferenceRequests: 0 }));
} catch (error) { h.persist('B13-source-lifecycle-failure.json', { stage, requests: h.requests, cleanup });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1;
} finally {
  if (deleted) assert.equal((await h.sql('UPDATE ai_knowledge_document SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [ref.documentId, deleted, before.updated_at])).rowCount, 1);
  if (inactive) await h.client(0, 'cleanup_source_active', kb, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: inactive.updatedAt, status: 'active' } });
}
