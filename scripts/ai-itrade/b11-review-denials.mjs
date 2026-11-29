// Real denial/failure acceptance; all temporary changes are exact, target-guarded and compensated.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0];
const ref = JSON.parse(readFileSync(resolve(h.directory, 'B11-campaign-review-reference.json'), 'utf8')).approved;
const base = '/client/plugins/ai-itrade/campaign-reviews';
const qs = '?' + new URLSearchParams({ enterpriseId: a.id, campaignId: ref.campaign.id });
const rows = async (sql, params = []) => (await h.sql(sql, params)).rows;
const checks = [], cleanups = [];
let stage = 'preflight', temporaryDisabled = false, disabledVersion;
const pass = name => checks.push({ name, status: 'PASS' });
try {
  await h.anonymous('ready', '/ready', 200); await h.login(0); await h.login(1);
  const member = (await rows('SELECT id,status,token_version FROM member_user WHERE id=$1 AND deleted_at IS NULL', [h.actor(1).id]))[0];
  assert.equal(member.status, 'active');
  const originalMembership = (await rows('SELECT id,status,updated_at::text AS updated_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2 AND status=\'active\' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL', [h.actor(1).id, a.workspaceId]))[0];
  assert.ok(originalMembership);
  const marker = new Date().toISOString(); let changed = false;
  try {
    stage = 'member-suspension';
    assert.equal((await h.sql("UPDATE client_workspace_membership SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [originalMembership.id, marker, originalMembership.updated_at])).rowCount, 1); changed = true;
    await h.client(1, 'inactive_membership', base + '/' + ref.review.id + qs, 403); pass('inactive-membership-real-403');
  } finally {
    if (changed) {
      assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [originalMembership.id, marker, originalMembership.updated_at])).rowCount, 1);
      cleanups.push({ name: 'membership', status: 'RESTORED_EXACT_PRETEST' });
    }
  }
  await h.client(1, 'membership_restored', base + '/' + ref.review.id + qs, 200);

  stage = 'real-account-disable'; await h.setActorStatus(1, 'disabled', 'disable_operator'); temporaryDisabled = true;
  disabledVersion = (await rows('SELECT status,token_version FROM member_user WHERE id=$1', [member.id]))[0];
  assert.equal(disabledVersion.status, 'disabled'); assert.ok(disabledVersion.token_version > member.token_version);
  await h.client(1, 'disabled_account_review', base + '/' + ref.review.id + qs, 401); pass('disabled-account-real-401');
  stage = 'restore-only-our-test-disabled-account';
  const beforeEnable = (await rows('SELECT status,token_version FROM member_user WHERE id=$1', [member.id]))[0];
  assert.deepEqual(beforeEnable, disabledVersion);
  await h.setActorStatus(1, 'active', 'reenable_operator'); temporaryDisabled = false;
  cleanups.push({ name: 'synthetic-operator-account', status: 'REENABLED_PREVIOUSLY_ACTIVE_ONLY' });
  await h.client(1, 'old_session_stays_revoked', base + '/' + ref.review.id + qs, 401); pass('reenable-never-restores-old-session');
  await h.login(1, true); await h.client(1, 'fresh_session_review', base + '/' + ref.review.id + qs, 200); pass('fresh-login-saved-review-recovers');

  // A fresh genuine draft from an existing saved result: no model invocation or synthetic success seed.
  stage = 'audit-rollback-draft';
  const c = (await h.client(1, 'audit_draft', '/client/plugins/ai-itrade/campaigns', 201, { method: 'POST', body: {
    enterpriseId: a.id, taskId: ref.campaign.taskId, generationId: ref.campaign.generationId, resultRevision: ref.campaign.resultRevision,
    template: { heading: 'B11 审计回滚合成活动', body: '仅隔离测试，验证审计失败不会提交批准。', ctaText: '合成咨询' },
    idempotencyKey: 'b11_audit_' + randomUUID().replaceAll('-', ''),
  } })).data.campaign;
  const application = (await h.client(1, 'audit_application', base, 201, { method: 'POST', body: {
    enterpriseId: a.id, campaignId: c.id, expectedRevision: 1, idempotencyKey: 'b11_audit_' + randomUUID().replaceAll('-', ''),
  } })).data;
  const name = 'b11_audit_' + randomUUID().replaceAll('-', '').slice(0, 16), cid = h.invocation + '_audit_failure';
  assert.match(name, /^b11_audit_[a-f0-9]{16}$/); assert.match(cid, /^[a-z0-9_]+$/);
  let installed = false;
  try {
    stage = 'install-exact-cid-only-audit-failure';
    await withTestDatabase(async db => {
      await db.query('BEGIN');
      try {
        await db.query(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
          IF NEW.module='ai-itrade-business' AND NEW.action='marketing-task.campaign-review-decide' AND NEW.status='success'
            AND NEW.request_summary->>'correlationId'='${cid}' THEN RAISE EXCEPTION 'B11 synthetic audit failure' USING ERRCODE='P0001'; END IF;
          RETURN NEW; END $$`);
        await db.query(`CREATE TRIGGER ${name} BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ${name}()`);
        await db.query('COMMIT'); installed = true;
      } catch (error) { await db.query('ROLLBACK'); throw error; }
    });
    stage = 'real-http-audit-rollback';
    await h.client(0, 'audit_failure', base + '/' + application.id + '/decision', 503, { method: 'POST', body: {
      enterpriseId: a.id, campaignId: c.id, expectedRevision: 1, expectedDecisionRevision: 0, decision: 'approved',
      reason: '此合成批准必须随失败审计整体回滚。', idempotencyKey: 'b11_audit_' + randomUUID().replaceAll('-', ''),
    } });
    assert.equal((await rows('SELECT 1 FROM ai_itrade_campaign_review_decision WHERE review_id=$1', [application.id])).length, 0);
    const audit = await rows("SELECT status FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=$1", [cid]);
    assert.deepEqual(audit.map(x => x.status), ['failed']); pass('real-audit-outage-rolls-back-decision-and-success-audit');
  } finally {
    if (installed) await withTestDatabase(async db => {
      const { rows: definitions } = await db.query("SELECT pg_get_triggerdef(oid) definition FROM pg_trigger WHERE tgname=$1 AND tgrelid='audit_log'::regclass", [name]);
      assert.equal(definitions.length, 1); assert.ok(definitions[0].definition.includes(name + '()'));
      await db.query(`DROP TRIGGER ${name} ON audit_log`); await db.query(`DROP FUNCTION ${name}()`);
      cleanups.push({ name: 'exact-cid-audit-fault', status: 'REMOVED' });
    });
  }
  const pending = (await h.client(0, 'rollback_pending_still_readable', base + '/' + application.id + '?' + new URLSearchParams({ enterpriseId: a.id, campaignId: c.id }), 200)).data;
  assert.equal(pending.status, 'pending'); pass('rollback-preserves-immutable-pending-application');
  h.persist('B11-review-denials-reference.json', { pending });
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-review-denials.json'), JSON.stringify({ status: 'PASS', checks, cleanups, requests: h.requests,
    realHttp: true, exactTemporaryChangesOnly: true, inferenceRequests: 0 }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, cleanups }));
} catch (error) {
  if (temporaryDisabled) {
    try {
      const current = (await rows('SELECT status,token_version FROM member_user WHERE id=$1', [h.actor(1).id]))[0];
      if (disabledVersion && JSON.stringify(current) === JSON.stringify(disabledVersion)) {
        await h.setActorStatus(1, 'active', 'failure_cleanup_operator'); temporaryDisabled = false;
        cleanups.push({ name: 'synthetic-operator-account', status: 'REENABLED_PREVIOUSLY_ACTIVE_ONLY' });
      }
    } catch { cleanups.push({ name: 'synthetic-operator-account', status: 'CLEANUP_REQUIRED' }); }
  }
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-review-denials-failed.json'), JSON.stringify({ status: 'FAIL', stage,
    error: error.code ?? error.message, checks, cleanups, requests: h.requests, temporaryDisabled }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message, temporaryDisabled })); process.exitCode = 1;
}
