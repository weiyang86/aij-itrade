// Root-only supplementary live authorization matrix. Temporary changes compensate ONLY exact pretest state.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], base = readSyntheticCredentials();
const news = JSON.parse(readFileSync(resolve(h.directory, 'B13-news-fixtures.json'), 'utf8'));
const sharing = JSON.parse(readFileSync(resolve(h.directory, 'B13-sharing-reference.json'), 'utf8'));
const n = '/client/plugins/ai-itrade/trade-news', s = '/client/plugins/ai-itrade/knowledge-sharing', d = '/plugins/ai-itrade/admin/model-operations/runs';
const qs = '?enterpriseId=' + a.id, qid = news.samples[0].questionId, checks = [], cleanup = [], grants = new Map();
const pass = name => checks.push({ name, status: 'PASS' }), rows = async (sql, args = []) => (await h.sql(sql, args)).rows;
let stage = 'ready', clientDisabled, adminDisabled = false;
const admin = base.admins[2]; let token;
async function secondLogin(name) {
  token = (await h.anonymous(name, '/auth/login', 200, { method: 'POST', body: { username: admin.username, password: admin.password } })).data.accessToken;
  assert.ok(typeof token === 'string');
}
const second = (name, path, expected) => h.anonymous(name, path, expected, { headers: { authorization: 'Bearer ' + token } });
async function grant(code, present) {
  await withTestDatabase(async db => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
      const members = (await db.query('SELECT user_id FROM sys_user_role WHERE role_id=$1 ORDER BY user_id', [admin.roleId])).rows;
      assert.deepEqual(members.map(r => r.user_id), [admin.id]);
      const [p] = (await db.query("SELECT id FROM sys_permission WHERE permission_code=$1 AND status='active'", [code])).rows; assert.ok(p);
      if (present) {
        assert.equal((await db.query('SELECT id FROM sys_role_permission WHERE role_id=$1 AND permission_id=$2', [admin.roleId, p.id])).rowCount, 0);
        const id = randomUUID(); await db.query('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [id, admin.roleId, p.id]); grants.set(code, { id, permissionId: p.id });
      } else {
        const g = grants.get(code); assert.ok(g);
        assert.equal((await db.query('DELETE FROM sys_role_permission WHERE id=$1 AND role_id=$2 AND permission_id=$3', [g.id, admin.roleId, g.permissionId])).rowCount, 1); grants.delete(code);
      }
      await db.query('COMMIT');
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
}
async function temporaryClientGrantRevocation(actor, code, operation) {
  const [g] = await rows(`SELECT g.id,g.updated_at::text AS updated_at FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [h.actor(actor).id, a.workspaceId, code]);
  assert.ok(g); const marker = new Date().toISOString(); let removed = false;
  try { assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1); removed = true; await operation(); }
  finally { if (removed) { assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, marker, g.updated_at])).rowCount, 1); cleanup.push('exact-pretest-client-grant-' + actor + '-' + code); } }
}
try {
  await h.anonymous('ready', '/ready', 200); for (const actor of [0, 1, 2, 4]) await h.login(actor);
  stage = 'news-matrix';
  await h.anonymous('news_anonymous', n + '/sources' + qs, 401);
  await h.client(4, 'news_cross_enterprise', n + '/sources' + qs, 403);
  await h.client(0, 'news_forged_enterprise', n + '/sources?enterpriseId=' + randomUUID(), 403);
  assert.equal((await h.client(2, 'news_query_only_no_other_sources', n + '/sources' + qs, 200)).data.total, 0);
  for (const actor of [1, 2]) await h.client(actor, 'news_other_user_' + actor, n + '/questions/' + qid + qs, 404);
  await h.client(0, 'news_extra_trusted_body_rejected', n + '/questions', 400, { method: 'POST', body: {
    enterpriseId: a.id, sourceDocumentId: news.samples[0].documentId, sourceRevision: 1, question: 'newspaper export', idempotencyKey: 'body-rejected', memberId: h.actor(1).id } });
  const normalized = (await h.client(0, 'news_normalized_replay', n + '/questions', 201, { method: 'POST', body: {
    enterpriseId: a.id, sourceDocumentId: news.samples[0].documentId, sourceRevision: 1, question: '  newspaper export  ', idempotencyKey: 'b13-news-evidence-v2-newspaper' } })).data;
  assert.equal(normalized.question.id, qid); assert.equal(normalized.question.status, 'answered');
  await h.client(0, 'news_key_source_conflict', n + '/questions', 409, { method: 'POST', body: {
    enterpriseId: a.id, sourceDocumentId: news.samples[1].documentId, sourceRevision: 1, question: 'industry packaging', idempotencyKey: 'b13-news-evidence-v2-newspaper' } });
  for (const [index, sample] of news.samples.entries()) {
    const answer = (await h.client(0, 'news_answer_' + index, n + '/questions/' + sample.questionId + qs, 200)).data;
    assert.equal(answer.question.status, 'answered');
    const source = (await h.client(0, 'news_source_' + index, n + '/questions/' + sample.questionId + '/source' + qs, 200)).data;
    for (const l of source.original.locations) assert.equal(source.original.content.slice(l.start, l.end), l.text);
    const exp = (await h.client(0, 'news_export_' + index, n + '/questions/' + sample.questionId + '/export' + qs, 200)).data;
    assert.equal(exp.answer, answer.question.answer); assert.equal(exp.source.sourceDocumentId, sample.documentId);
  }
  await temporaryClientGrantRevocation(0, 'workspace.knowledge.query', async () => {
    for (const [name, path] of [['sources', '/sources'], ['answer', '/questions/' + qid], ['export', '/questions/' + qid + '/export']]) await h.client(0, 'news_revoked_' + name, n + path + qs, 403);
  });
  await h.setActorStatus(0, 'disabled', 'news_disable_synthetic_account'); clientDisabled = 0;
  await h.client(0, 'news_disabled_old_session', n + '/questions/' + qid + qs, 401);
  await h.setActorStatus(0, 'active', 'news_reenable_exact_pretest'); clientDisabled = undefined;
  await h.client(0, 'news_reenabled_old_session_stays_invalid', n + '/questions/' + qid + qs, 401);
  await h.login(0, true);
  assert.equal((await h.client(0, 'news_relogin_restore', n + '/questions/' + qid + qs, 200)).data.question.id, qid);
  pass('news_three_sources_history_export_normalization_scope_revocation_disabled_and_relogin');

  stage = 'sharing-grants-members-and-account';
  const source = s + '/publications/' + sharing.publicationId + '/source' + qs + '&query=' + encodeURIComponent(sharing.query);
  await temporaryClientGrantRevocation(2, 'workspace.knowledge.query', async () => {
    await h.client(2, 'sharing_revoked_source', source, 403);
    await h.client(2, 'sharing_revoked_query', s + '/query', 403, { method: 'POST', body: { enterpriseId: a.id, query: sharing.query } });
  });
  const [m] = await rows("SELECT id,updated_at::text AS updated_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2 AND status='active' AND deleted_at IS NULL", [h.actor(2).id, a.workspaceId]);
  assert.ok(m); const marker = new Date().toISOString(); let suspended = false;
  try {
    assert.equal((await h.sql("UPDATE client_workspace_membership SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [m.id, marker, m.updated_at])).rowCount, 1); suspended = true;
    await h.client(2, 'sharing_invalid_member_source', source, 403);
  } finally { if (suspended) { assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [m.id, marker, m.updated_at])).rowCount, 1); cleanup.push('exact-pretest-membership'); } }
  await h.setActorStatus(2, 'disabled', 'sharing_disable_synthetic_account'); clientDisabled = 2;
  await h.client(2, 'sharing_disabled_session', source, 401);
  await h.setActorStatus(2, 'active', 'sharing_reenable_exact_pretest'); clientDisabled = undefined;
  await h.client(2, 'sharing_old_session_stays_invalid', source, 401);
  await h.login(2, true); await h.client(2, 'sharing_query_only_relogin', source, 200);
  pass('sharing_query_only_no_extra_operate_revocation_invalid_member_disabled_old_session_and_relogin');

  stage = 'admin-original-session-rbac-grants-and-export';
  await h.anonymous('model_anonymous', d, 401);
  await h.client(0, 'model_client_token_rejected', d, 401);
  const list = (await h.admin('model_project_pagination', d + '?pageSize=100', 200)).data;
  assert.equal(list.total, (await rows('SELECT count(*)::int AS total FROM ai_agent_run WHERE project_id=$1', [h.projectId]))[0].total);
  const chosen = list.items.find(r => r.runId === 'b199c370-7058-47dc-9306-450c71171953'); assert.ok(chosen);
  const detail = (await h.admin('model_known_source', d + '/' + chosen.runId, 200)).data;
  assert.equal(detail.sourceStatus, 'available'); assert.ok(detail.traces.length > 0);
  for (const t of detail.traces) if (t.costSource === 'unreported') { assert.equal(t.costAmountNanos, null); assert.equal(t.costCurrency, null); }
  await h.admin('model_unknown_run', d + '/' + randomUUID(), 404);
  await h.admin('model_extra_filter_rejected', d + '?workspaceId=' + a.workspaceId, 400);
  const page = (await h.admin('model_second_page', d + '?page=2&pageSize=10', 200)).data;
  assert.equal(page.total, list.total); assert.deepEqual(page.items.map(r => r.runId), list.items.slice(10, 20).map(r => r.runId));
  await secondLogin('model_unprivileged_sys_login'); await second('model_unprivileged_sysuser', d, 403);
  await grant('admin.runtime.read', true);
  const limited = (await second('model_metadata_only_sysuser', d + '/' + chosen.runId, 200)).data;
  assert.equal(limited.source, null); assert.equal(limited.sourceStatus, 'unauthorized'); assert.deepEqual(limited.auditIds, []);
  await second('model_export_requires_extra_permission', d + '/' + chosen.runId + '/export', 403);
  await grant('plugin.ai-itrade.model-operations.export', true);
  const exp = (await second('model_redacted_export', d + '/' + chosen.runId + '/export', 200)).data;
  assert.equal(exp.redacted, true); assert.equal(exp.run.source, null);
  const json = JSON.stringify(exp); for (const forbidden of ['"snapshot":', '"input":', '"output":', '"memberId":', '"workspaceId":', '"correlationId":', '"headers":', '"secretRef":']) assert.ok(!json.includes(forbidden));
  await grant('plugin.ai-itrade.model-operations.export', false);
  await second('model_export_revoked_next_request', d + '/' + chosen.runId + '/export', 403);
  const [initial] = await rows('SELECT status FROM sys_user WHERE id=$1 AND deleted_at IS NULL', [admin.id]); assert.equal(initial.status, 'active');
  await h.admin('model_disable_exact_synthetic_sysuser', '/admin/users/' + admin.id + '/status', 200, { method: 'PATCH', body: { enabled: false } }); adminDisabled = true;
  await second('model_disabled_old_sys_session', d, 401);
  await h.admin('model_reenable_exact_pretest_sysuser', '/admin/users/' + admin.id + '/status', 200, { method: 'PATCH', body: { enabled: true } }); adminDisabled = false;
  await second('model_reenabled_old_sys_session_invalid', d, 401);
  await secondLogin('model_new_sys_session_login'); await second('model_new_sys_session_read', d, 200);
  await grant('admin.runtime.read', false); await second('model_runtime_read_revoked', d, 403);
  cleanup.push('only-new-temporary-sys-role-grants-removed', 'synthetic-accounts-restored-with-old-sessions-still-invalid');
  pass('admin_original_sysuser_project_filter_explicit_source_grant_redacted_export_rbac_revocation_and_disabled_session');
  const record = { status: 'PASS', checks, cleanup, requests: h.requests, inferenceRequests: 0, realHttp: true };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B13-access-http.json'), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, inferenceRequests: 0, cleanup }));
} catch (error) {
  h.persist('B13-access-http-failure.json', { status: 'FAIL', stage, requests: h.requests, cleanup });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1;
} finally {
  if (clientDisabled !== undefined) await h.setActorStatus(clientDisabled, 'active', 'cleanup_client_status');
  if (adminDisabled) await h.admin('cleanup_sys_status', '/admin/users/' + admin.id + '/status', 200, { method: 'PATCH', body: { enabled: true } });
  for (const code of [...grants.keys()]) await grant(code, false);
}
