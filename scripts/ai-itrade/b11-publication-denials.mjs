// Root-only real current-authority acceptance. Explicit execution; no copied credentials.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], actor = h.actor(0);
const query = async (sql, params = []) => (await h.sql(sql, params)).rows;
const checks = [], cleanup = [];
let stage = 'preflight', disabled, initial, failure;
const pass = name => checks.push({ name, status: 'PASS' });
try {
  await h.anonymous('ready', '/ready', 200); await h.login(0);
  const [p] = await query(`SELECT p.id,p.public_slug,p.campaign_id,p.revision FROM ai_itrade_campaign_publication p
    JOIN ai_itrade_campaign_review_decision d ON d.review_id=p.review_id
    WHERE p.project_id=$1 AND p.enterprise_id=$2 AND p.published_by_member_id=$3 AND d.reviewer_member_id=$3
      AND p.status='published' AND p.campaign_id='72215381-628f-4549-b40b-9fc58da9d552'`, [h.projectId, a.id, actor.id]);
  assert.ok(p, 'ROOT_NATIVE_APPROVED_PUBLICATION_REQUIRED');
  const publicPath = '/public/plugins/ai-itrade/campaigns/' + p.public_slug;
  const lead = { contactName: 'B11拒绝路径合成联系人', email: 'b11-denial@example.test', consent: true };
  const internal = '/client/plugins/ai-itrade/campaign-publications/' + p.id + '?' + new URLSearchParams({ enterpriseId: a.id, campaignId: p.campaign_id });
  await h.anonymous('initial_public', publicPath, 200);
  const [grant] = await query(`SELECT g.id,g.updated_at::text AS updated_at FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
    JOIN client_workspace_permission q ON q.id=g.permission_id AND q.code='plugin.ai-itrade.campaign.review' AND q.status='active' AND q.deleted_at IS NULL
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL AND m.disabled_at IS NULL AND m.removed_at IS NULL
      AND (SELECT count(*) FROM client_workspace_membership x WHERE x.role_id=m.role_id AND x.deleted_at IS NULL)=1`, [actor.id, a.workspaceId]);
  assert.ok(grant); let removed = false; const marker = new Date().toISOString();
  try {
    stage = 'original-review-permission-revoked';
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [grant.id, marker, grant.updated_at])).rowCount, 1); removed = true;
    await h.anonymous('revoked_review_public', publicPath, 404);
    await h.anonymous('revoked_review_lead', publicPath + '/leads', 404, { method: 'POST', body: lead });
    pass('current-review-authority-revoked-public-and-lead-404');
  } finally {
    if (removed) {
      assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [grant.id, marker, grant.updated_at])).rowCount, 1);
      cleanup.push({ name: 'previously-active-review-grant', status: 'RESTORED_EXACT_PRETEST' });
    }
  }
  await h.anonymous('grant_restored_public', publicPath, 200);
  const [membership] = await query(`SELECT id,updated_at::text AS updated_at FROM client_workspace_membership
    WHERE member_id=$1 AND workspace_id=$2 AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL`, [actor.id, a.workspaceId]);
  assert.ok(membership); let suspended = false; const membershipMarker = new Date().toISOString();
  try {
    stage = 'original-membership-suspended';
    assert.equal((await h.sql("UPDATE client_workspace_membership SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [membership.id, membershipMarker, membership.updated_at])).rowCount, 1); suspended = true;
    await h.anonymous('suspended_public', publicPath, 404);
    await h.anonymous('suspended_lead', publicPath + '/leads', 404, { method: 'POST', body: lead });
    await h.client(0, 'suspended_private', internal, 403);
    pass('current-membership-suspension-public-404-private-403');
  } finally {
    if (suspended) {
      assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [membership.id, membershipMarker, membership.updated_at])).rowCount, 1);
      cleanup.push({ name: 'previously-active-membership', status: 'RESTORED_EXACT_PRETEST' });
    }
  }
  [initial] = await query('SELECT status,token_version FROM member_user WHERE id=$1 AND deleted_at IS NULL', [actor.id]);
  assert.equal(initial.status, 'active'); stage = 'original-admin-disable';
  await h.setActorStatus(0, 'disabled', 'disable_public_actor');
  [disabled] = await query('SELECT status,token_version FROM member_user WHERE id=$1', [actor.id]);
  assert.equal(disabled.status, 'disabled'); assert.ok(disabled.token_version > initial.token_version);
  await h.anonymous('disabled_public', publicPath, 404);
  await h.anonymous('disabled_lead', publicPath + '/leads', 404, { method: 'POST', body: lead });
  await h.client(0, 'disabled_private', internal, 401);
  pass('disabled-publisher-reviewer-public-404-private-401');
  assert.deepEqual((await query('SELECT status,token_version FROM member_user WHERE id=$1', [actor.id]))[0], disabled);
  await h.setActorStatus(0, 'active', 'reenable_public_actor'); disabled = undefined;
  cleanup.push({ name: 'previously-active-account', status: 'REENABLED_PREVIOUSLY_ACTIVE_ONLY' });
  await h.client(0, 'old_session_invalid', internal, 401);
  await h.anonymous('active_public_rechecked', publicPath, 200);
  pass('reenable-does-not-revive-old-private-session');
  assert.equal((await query('SELECT 1 FROM ai_itrade_lead WHERE publication_id=$1 AND normalized_email=$2', [p.id, lead.email])).length, 0);
  stage = 'original-persistent-rate-limit';
  const nonexistentSlug = randomBytes(24).toString('base64url');
  for (let i = 1; i <= 20; i++) await h.anonymous('rate_missing_' + i, '/public/plugins/ai-itrade/campaigns/' + nonexistentSlug + '/leads', 404, { method: 'POST', body: lead });
  // Deliberately the LAST HTTP request: a planned boundary assertion, never retry after 429.
  await h.anonymous('rate_boundary_21', '/public/plugins/ai-itrade/campaigns/' + nonexistentSlug + '/leads', 429, { method: 'POST', body: lead });
  pass('original-persistent-per-form-IP20-per15minutes-21st429');
  const rows = await query(`SELECT status FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=$1`, [h.invocation + '_rate_boundary_21']);
  assert.ok(rows.length && rows.every(r => r.status === 'failed')); pass('rate-denial-original-audit');
  stage = 'completed';
} catch (error) {
  failure = { code: /^[A-Z0-9_]{1,80}$/.test(error?.code ?? '') ? error.code : 'B11_DENIAL_CHECK_FAILED', stage };
  if (disabled) {
    try {
      assert.deepEqual((await query('SELECT status,token_version FROM member_user WHERE id=$1', [actor.id]))[0], disabled);
      await h.setActorStatus(0, 'active', 'compensate_our_disabled_actor'); disabled = undefined;
      cleanup.push({ name: 'previously-active-account', status: 'REENABLED_PREVIOUSLY_ACTIVE_ONLY' });
    } catch { cleanup.push({ name: 'previously-active-account', status: 'CLEANUP_REQUIRED' }); }
  }
  process.exitCode = 1;
}
const status = stage === 'completed' && !disabled ? 'PASS' : 'FAIL';
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-publication-denials.json'), JSON.stringify({ status, stage, checks, cleanup, requests: h.requests,
  realHttp: true, failure, modelRequests: 0, temporaryDisabled: !!disabled, rateBoundaryLastRequest: true }, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status, stage, checks: checks.length, requests: h.requests.length }));
