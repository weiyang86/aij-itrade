// Root-only live lifecycle, authority and lock-order checks. No inference, no counter resets.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], q = '?enterpriseId=' + a.id;
const s = '/client/plugins/ai-itrade/knowledge-sharing', n = '/client/plugins/ai-itrade/trade-news', kb = '/client/plugins/ai-itrade/enterprise-knowledge/documents';
const reference = JSON.parse(readFileSync(resolve(h.directory, 'B13-sharing-reference.json'), 'utf8'));
const news = JSON.parse(readFileSync(resolve(h.directory, 'B13-news-fixtures.json'), 'utf8'));
const checks = [], cleanup = [], pass = name => checks.push({ name, status: 'PASS' });
const rows = async (sql, args = []) => (await h.sql(sql, args)).rows;
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
let stage = 'ready';
const post = async (actor, label, path, body, expected = 201) => (await h.client(actor, label, path, expected,
  { method: 'POST', body: { enterpriseId: a.id, ...body } })).data;
async function revoke(code, operation) {
  const [g] = await rows(`SELECT g.id,g.updated_at::text AS updated_at FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [h.actor(0).id, a.workspaceId, code]);
  assert.ok(g); const marker = new Date().toISOString(); let removed = false;
  try {
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1); removed = true;
    await operation();
  } finally { if (removed) { assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1); cleanup.push('exact-pretest-' + code); } }
}
async function waitForBlocker(db, holder) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const { rows: [result] } = await db.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [holder]);
    if (result.n > 0) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.fail('No real blocked database request reached the barrier');
}
try {
  await h.anonymous('ready', '/ready', 200); for (const actor of [0, 1, 2]) await h.login(actor);
  const originalSlots = (await rows('SELECT count(*)::int AS n FROM ai_evaluation_budget_reservation'))[0].n;
  stage = 'manage-without-query-and-no-model-permission-side-effect';
  await revoke('workspace.ai.execute', async () => {
    const count = (await rows('SELECT count(*)::int AS n FROM ai_itrade_trade_news_question'))[0].n;
    await post(0, 'news_missing_ai_permission', n + '/questions', { sourceDocumentId: news.samples[0].documentId, sourceRevision: 1,
      question: 'newspaper export', idempotencyKey: 'b13-denied-before-intent-' + suffix }, 403);
    assert.equal((await rows('SELECT count(*)::int AS n FROM ai_itrade_trade_news_question'))[0].n, count);
  });
  await revoke('workspace.knowledge.query', async () => {
    await h.client(0, 'sharing_manage_only_sources', s + '/sources' + q, 200);
    await h.client(0, 'sharing_manage_only_mine', s + '/requests' + q + '&queue=mine', 200);
    const document = (await h.client(0, 'sharing_manage_only_create', kb, 201, { method: 'POST', body: {
      enterpriseId: a.id, documentCode: 'b13-manage-' + suffix, title: '合成manage与query分工资料', content: '纯合成 independent manage export。拥有管理权限不附赠查询权限。' } })).data;
    let r = await post(0, 'sharing_manage_only_apply', s + '/requests', { documentId: document.id, sourceRevision: 1, purpose: '验证最小独立权限', idempotencyKey: suffix + 'manage' });
    await h.client(0, 'sharing_manage_only_detail', s + '/requests/' + r.id + q, 200);
    r = await post(1, 'sharing_manage_only_review', s + '/requests/' + r.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '独立有权成员核对准确V1' });
    r = await post(0, 'sharing_manage_only_publish', s + '/requests/' + r.id + '/publish', { expectedRevision: 2, idempotencyKey: suffix + 'publish' });
    await post(0, 'sharing_manage_does_not_grant_query', s + '/query', { query: 'independent manage' }, 403);
    const found = await post(2, 'sharing_reader_author_has_no_query', s + '/query', { query: 'independent manage' });
    assert.ok(found.citations.some(c => c.publicationId === r.publication.id));
    await post(0, 'sharing_manage_only_withdraw', s + '/requests/' + r.id + '/withdraw', { expectedRevision: 3, idempotencyKey: suffix + 'withdraw', reason: '合成最小权限验证结束' });
  });
  pass('manage_query_independence_and_AI_denial_precedes_intent_persistence');

  stage = 'empty-shared-pages-still-use-original-AI-lifecycle';
  const [installation] = await rows("SELECT id,updated_at::text AS updated_at FROM plugin_installation WHERE project_id=$1 AND plugin_code='aij-ai' AND status='enabled'", [h.projectId]); assert.ok(installation);
  const marker = new Date().toISOString(); let disabled = false;
  try {
    await withTestDatabase(async db => { await db.query('BEGIN'); try {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['plugin-lifecycle:' + h.projectId + ':aij-ai']);
      assert.equal((await db.query("UPDATE plugin_installation SET status='installed',updated_at=$2::timestamp WHERE id=$1 AND status='enabled' AND updated_at::text=$3", [installation.id, marker, installation.updated_at])).rowCount, 1);
      await db.query('COMMIT'); disabled = true;
    } catch (error) { await db.query('ROLLBACK'); throw error; } });
    await h.client(2, 'sharing_disabled_AI_empty_page', s + '/published' + q + '&page=10000', 404);
    await post(2, 'sharing_disabled_AI_zero_evidence', s + '/query', { query: 'nevermatching' + suffix + ' unknownzz' }, 404);
    await h.client(0, 'news_disabled_AI', n + '/sources' + q, 404);
  } finally { if (disabled) { assert.equal((await h.sql("UPDATE plugin_installation SET status='enabled',updated_at=$3::timestamp WHERE id=$1 AND status='installed' AND updated_at=$2::timestamp", [installation.id, marker, installation.updated_at])).rowCount, 1); cleanup.push('exact-pretest-enabled-AI-installation'); } }
  pass('empty_shared_pages_and_zero_evidence_fail_closed_on_original_plugin_disable');

  stage = 'exact-refusal-source-binding-and-current-version-conflict';
  let document = (await h.client(0, 'news_refusal_source', kb, 201, { method: 'POST', body: { enterpriseId: a.id, documentCode: 'b13-refusal-' + suffix,
    title: '合成拒答来源边界样例', content: '纯合成来源，记录2026-11-30。alpha beta export 是样例标签；没有其他问题依据。' } })).data;
  await h.sql(`INSERT INTO ai_itrade_trade_news_source(source_document_id,source_revision,category,sample_date,project_id,enterprise_id,workspace_id,owner_member_id)
    VALUES($1,1,'policy','2026-11-30',$2,$3,$4,$5)`, [document.id, h.projectId, a.id, a.workspaceId, h.actor(0).id]);
  const body = { sourceDocumentId: document.id, sourceRevision: 1, question: 'unmatchedzz unknownzz？', idempotencyKey: 'b13-refusal-' + suffix };
  const refusal = await post(0, 'news_unicode_refusal', n + '/questions', body);
  assert.equal(refusal.question.status, 'refused'); assert.equal(refusal.query, body.question.normalize('NFKC'));
  assert.equal((await h.client(0, 'news_original_refusal_read', kb.replace('/documents', '/questions') + '/' + refusal.question.id + q, 200)).data.status, 'refused');
  document = (await h.client(0, 'news_refusal_source_v2', kb + '/' + document.id, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: document.updatedAt, title: '合成拒答来源已更新' } })).data;
  await post(0, 'news_stale_selection_409', n + '/questions', { ...body, idempotencyKey: suffix + 'stale' }, 409);
  await h.client(0, 'news_stale_refusal_409', n + '/questions/' + refusal.question.id + q, 409);
  await h.client(0, 'news_generic_refusal_stale_409', kb.replace('/documents', '/questions') + '/' + refusal.question.id + q, 409);
  const history = (await h.client(0, 'news_history_excludes_stale_refusal', n + '/questions' + q + '&pageSize=100', 200)).data;
  assert.ok(!history.items.some(r => r.question.id === refusal.question.id));
  await h.client(0, 'news_refusal_deactivate', kb + '/' + document.id, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: document.updatedAt, status: 'inactive' } });
  await h.client(0, 'news_inactive_refusal_404', n + '/questions/' + refusal.question.id + q, 404);
  assert.equal((await rows(`SELECT count(*)::int AS n FROM ai_itrade_trade_news_question n JOIN ai_knowledge_question q ON q.id=n.question_id
    WHERE q.status='refused' AND q.application_context->'selectedSource' IS NULL`))[0].n, 0);
  pass('selected_refusal_remains_source_bound_through_original_history_version_and_inactive_paths');

  stage = 'real-lock-order-barriers';
  await withTestDatabase(async db => {
    await db.query('BEGIN'); const { rows: [holder] } = await db.query('SELECT pg_backend_pid() AS id'); let pending;
    try {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['plugin-lifecycle:' + h.projectId + ':ai-itrade']);
      pending = h.admin('model_real_lock_barrier', '/plugins/ai-itrade/admin/model-operations/runs?pageSize=1', 200);
      await waitForBlocker(db, holder.id);
      assert.equal((await db.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS available', ['plugin-lifecycle:' + h.projectId + ':aij-ai'])).rows[0].available, true);
    } finally { await db.query('ROLLBACK'); if (pending) await pending; }
  });
  await withTestDatabase(async db => {
    await db.query('BEGIN'); const { rows: [holder] } = await db.query('SELECT pg_backend_pid() AS id'); let pending;
    try {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['aij-client-workspace-membership:' + a.workspaceId]);
      pending = post(2, 'sharing_real_lock_barrier', s + '/query', { query: reference.query });
      await waitForBlocker(db, holder.id);
      assert.equal((await db.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS available', ['plugin-lifecycle:' + h.projectId + ':aij-ai'])).rows[0].available, false);
    } finally { await db.query('ROLLBACK'); if (pending) await pending; }
  });
  pass('two_real_connections_prove_Admin_ai_itrade_before_aij_ai_and_sharing_AI_before_membership');

  stage = 'concurrent-idempotent-apply-decision-publication';
  const currentSource = (await h.client(0, 'sharing_current_original_revision', '/client/plugins/ai-itrade/enterprise-knowledge/documents/' + reference.documentId + q, 200)).data;
  const sharedBody = { documentId: reference.documentId, sourceRevision: currentSource.revision,
    purpose: '合成并发幂等验证，沿用服务器当前保存版本V' + currentSource.revision, idempotencyKey: suffix + 'concurrent' };
  const applications = await Promise.all([0, 1].map(i => post(0, 'sharing_concurrent_apply_' + i, s + '/requests', sharedBody)));
  assert.equal(applications[0].id, applications[1].id); const id = applications[0].id;
  const decisions = await Promise.all([0, 1].map(i => post(1, 'sharing_concurrent_decision_' + i, s + '/requests/' + id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '同一独立复核决定自然重放' })));
  assert.ok(decisions.every(r => r.status === 'approved' && r.revision === 2));
  const publications = await Promise.all([0, 1].map(i => post(0, 'sharing_concurrent_publish_' + i, s + '/requests/' + id + '/publish', { expectedRevision: 2, idempotencyKey: suffix + 'concurrent-publish' })));
  assert.equal(publications[0].publication.id, publications[1].publication.id);
  assert.equal((await rows('SELECT count(*)::int AS n FROM ai_itrade_knowledge_share_publication WHERE request_id=$1::uuid', [id]))[0].n, 1);
  assert.equal((await rows('SELECT count(*)::int AS n FROM ai_itrade_knowledge_share_publication WHERE project_id=$1 AND enterprise_id=$2 AND document_id=$3 AND current=true', [h.projectId, a.id, reference.documentId]))[0].n, 1);
  h.persist('B13-sharing-reference.json', { ...reference, requestId: id, publicationId: publications[0].publication.id, concurrencyVerified: true });
  pass('actual_parallel_HTTP_returns_one_application_decision_and_current_publication');
  assert.equal((await rows('SELECT count(*)::int AS n FROM ai_evaluation_budget_reservation'))[0].n, originalSlots);
  const record = { status: 'PASS', checks, cleanup, requests: h.requests, inferenceRequests: 0, realPostgresBarriers: true, sourceQuestionId: refusal.question.id };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B13-boundaries-http.json'), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, inferenceRequests: 0, cleanup }));
} catch (error) { h.persist('B13-boundaries-http-failure.json', { status: 'FAIL', stage, requests: h.requests, cleanup });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
