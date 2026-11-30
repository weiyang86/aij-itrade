// Root-only current-scope checks. Temporary changes restore ONLY exact pretest
// state; original account actions deliberately invalidate old sessions.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0];
const shared = JSON.parse(readFileSync(resolve(h.directory, 'B14-shared-reference.json'), 'utf8'));
const trade = JSON.parse(readFileSync(resolve(h.directory, 'B14-trade-collaboration-reference.json'), 'utf8'));
const q = '?enterpriseId=' + a.id, s = '/client/plugins/ai-itrade/shared-knowledge-questions/questions/' + shared.questionId;
const d = '/client/plugins/ai-itrade/trade-documents/' + trade.recordId;
const checks = [], cleanup = [], pass = name => checks.push({ name, status: 'PASS' });
let stage = 'ready', disabled;
async function membership(actor, operation) {
  const [m] = (await h.sql(`SELECT id,updated_at::text AS stamp FROM client_workspace_membership
    WHERE member_id=$1 AND workspace_id=$2 AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL`, [h.actor(actor).id, a.workspaceId])).rows;
  assert.ok(m); const mark = new Date().toISOString(); let changed = false;
  try {
    assert.equal((await h.sql('UPDATE client_workspace_membership SET disabled_at=$2::timestamp WHERE id=$1 AND updated_at::text=$3 AND disabled_at IS NULL', [m.id, mark, m.stamp])).rowCount, 1);
    changed = true; await operation();
  } finally { if (changed) {
    assert.equal((await h.sql('UPDATE client_workspace_membership SET disabled_at=NULL WHERE id=$1 AND updated_at::text=$3 AND disabled_at=$2::timestamp', [m.id, mark, m.stamp])).rowCount, 1);
    cleanup.push('exact-pretest-membership-' + actor);
  } }
}
try {
  await h.anonymous('ready', '/ready', 200); for (const actor of [0, 1, 2]) await h.login(actor);
  stage = 'membership-current-recheck';
  await membership(1, async () => {
    for (const [label, suffix] of [['read', ''], ['source', '/source'], ['export', '/export']]) await h.client(1, 'shared_inactive_membership_' + label, s + suffix + q, 403);
  });
  await membership(2, async () => {
    await h.client(2, 'trade_inactive_membership_read', d + q, 403);
    await h.client(2, 'trade_inactive_membership_reports', d + '/reports' + q, 403);
  });
  assert.equal((await h.client(1, 'shared_member_restored_pretest', s + q, 200)).data.question.id, shared.questionId);
  pass('shared_and_trade_inactive_membership_denied_and_exact_pretest_restored');
  stage = 'source-lifecycle';
  const source = '/client/plugins/ai-itrade/enterprise-knowledge/documents/' + shared.documentId;
  const doc = (await h.client(0, 'shared_source_current_serializer', source + q, 200)).data;
  let inactive;
  try {
    inactive = (await h.client(0, 'shared_source_inactive', source, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: doc.updatedAt, status: 'inactive' } })).data;
    await h.client(1, 'shared_inactive_source_answer', s + q, 404);
    await h.client(1, 'shared_inactive_source_export', s + '/export' + q, 404);
  } finally { if (inactive) {
    await h.client(0, 'shared_source_restore_active', source, 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedUpdatedAt: inactive.updatedAt, status: 'active' } });
    cleanup.push('previously-active-synthetic-source-using-original-versioned-api');
  } }
  assert.equal((await h.client(1, 'shared_private_status_versions_do_not_replace_release', s + q, 200)).data.source.sourceRevision, shared.exactSourceRevision);
  const mark = new Date().toISOString(); let deleted = false;
  try {
    assert.equal((await h.sql('UPDATE ai_knowledge_document SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND application_code=$3', [shared.documentId, mark, 'ai-itrade'])).rowCount, 1); deleted = true;
    await h.client(1, 'shared_deleted_source_denied', s + q, 404);
    await h.client(1, 'shared_deleted_source_original_route_denied', '/client/plugins/ai-itrade/enterprise-knowledge/questions/' + shared.questionId + q, 404);
  } finally { if (deleted) {
    assert.equal((await h.sql('UPDATE ai_knowledge_document SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp', [shared.documentId, mark])).rowCount, 1);
    cleanup.push('exact-pretest-source-delete-marker');
  } }
  pass('source_inactive_deleted_and_new_private_status_versions_recheck_immutable_release');
  stage = 'reader-and-assignee-account-session';
  for (const [actor, path] of [[1, s], [2, d]]) {
    await h.setActorStatus(actor, 'disabled', 'disable_' + actor); disabled = actor;
    await h.client(actor, 'disabled_old_session_' + actor, path + q, 401);
    await h.setActorStatus(actor, 'active', 'restore_exact_active_' + actor); disabled = undefined;
    await h.client(actor, 'reenabled_old_session_still_invalid_' + actor, path + q, 401);
    await h.login(actor, true); await h.client(actor, 'new_session_restored_' + actor, path + q, 200);
  }
  pass('account_disable_invalidates_old_sessions_and_relogin_restores_current_authorized_data');
  const evidence = { status: 'PASS', checks, cleanup, requests: h.requests, realHttp: true, inferenceRequests: 0,
    existingSessionRevocationsPreserved: true, historicalRevokedRowsRestored: false };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B14-security-http.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length }));
} catch (e) {
  h.persist('B14-security-http-failure.json', { status: 'FAIL', stage, requests: h.requests, cleanup });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: e.code ?? e.message?.split('\n')[0] })); process.exitCode = 1;
} finally { if (disabled !== undefined) await h.setActorStatus(disabled, 'active', 'compensate_exact_pretest_active'); }
