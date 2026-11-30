// Root-only negative paths on the original isolated test owners; compensate only exact pretest active state.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], user = h.actor(2).id;
const checks = [], cleanup = [], rows = async (sql, args = []) => (await h.sql(sql, args)).rows;
const pass = name => checks.push({ name, status: 'PASS' });
const base = '/client/plugins/ai-itrade', recordId = 'f2efae22-c5cf-493e-96e1-b225222e0556';
const collab = base + '/marketing-tasks/' + recordId + '/collaboration';
const q = new URLSearchParams({ enterpriseId: a.id }).toString();
const triggerName = 'b12_acceptance_' + randomUUID().replaceAll('-', '');
let stage = 'preflight', fn = false, trigger = false, membership, disabled = false, sequence = 0;
const snapshot = async () => (await h.client(0, 'snapshot_' + (++sequence), collab + '?' + q, 200)).data;
async function setAssignment(present, name) {
  const current = await snapshot();
  return (await h.client(0, name, collab + '/members/' + user, 200,
    { method: present ? 'PUT' : 'DELETE', body: { enterpriseId: a.id, expectedRevision: current.revision } })).data;
}
async function dropFixture() {
  if (trigger) { await h.sql('DROP TRIGGER ' + triggerName + ' ON public.audit_log'); trigger = false; }
  if (fn) { await h.sql('DROP FUNCTION public.' + triggerName + '()'); fn = false; }
}
async function installAuditFixture(cid, behavior) {
  assert.match(triggerName, /^b12_acceptance_[a-f0-9]{32}$/);
  assert.equal((await rows('SELECT 1 FROM pg_proc WHERE proname=$1', [triggerName])).length, 0);
  const statement = "CREATE FUNCTION public." + triggerName + "() RETURNS trigger LANGUAGE plpgsql AS $b12$ BEGIN IF NEW.module='ai-itrade-business' AND NEW.status='success'"
    + " AND NEW.request_summary->>'projectId'='" + h.projectId + "' AND NEW.request_summary->>'correlationId'='" + cid + "' THEN " + behavior + '; END IF; RETURN NEW; END; $b12$';
  await h.sql(statement); fn = true;
  await h.sql('CREATE TRIGGER ' + triggerName + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + triggerName + '()'); trigger = true;
}
try {
  await h.anonymous('ready', '/ready', 200); await h.login(0); await h.login(2);
  assert.equal((await rows('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [recordId, user])).length, 0);
  stage = 'original-audit-failure-rolls-back-assignment';
  await installAuditFixture(h.invocation + '_audit_assign', "RAISE EXCEPTION 'B12 deliberate synthetic audit rollback'");
  const before = await snapshot();
  // The original BusinessAccess owner normalizes transaction/audit failures to 503.
  await h.client(0, 'audit_assign', collab + '/members/' + user, 503,
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: before.revision } });
  assert.equal((await rows('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [recordId, user])).length, 0);
  await dropFixture(); pass(stage);

  stage = 'invalid-member-redaction-and-revocable-old-assignment';
  await setAssignment(true, 'assign_before_suspend');
  const [old] = await rows("SELECT id,updated_at::text AS old_updated FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2 AND status='active' AND deleted_at IS NULL", [user, a.workspaceId]);
  assert.ok(old); const marker = new Date().toISOString();
  assert.equal((await h.sql("UPDATE client_workspace_membership SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [old.id, marker, old.old_updated])).rowCount, 1);
  membership = { ...old, marker };
  const hidden = (await snapshot()).assignees.find(row => row.memberId === user);
  assert.equal(hidden.available, false); assert.equal(hidden.displayName, null);
  await setAssignment(false, 'remove_suspended');
  await h.client(2, 'suspended_task', base + '/marketing-tasks/' + recordId + '?' + q, 403);
  assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [old.id, marker, old.old_updated])).rowCount, 1); membership = undefined;
  pass(stage);

  stage = 'v2-cohort-holds-assignment-until-success-audit-commit';
  await setAssignment(true, 'assign_for_lock');
  await installAuditFixture(h.invocation + '_locked_overview', 'PERFORM pg_sleep(2)');
  const pending = h.client(2, 'locked_overview', base + '/business-overview?' + q + '&v=2&days=30', 200);
  let sleeping = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await rows("SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event='PgSleep' AND query LIKE '%audit_log%'")).length) { sleeping = true; break; }
    await new Promise(done => setTimeout(done, 40));
  }
  assert.equal(sleeping, true);
  const revokeStart = Date.now(), revoke = setAssignment(false, 'revoke_during_overview');
  const overview = (await pending).data; await revoke;
  assert.ok(Date.now() - revokeStart >= 300);
  const prior = overview.metrics.find(row => row.id === 'publication-records').value;
  const after = (await h.client(2, 'next_pinned_overview', base + '/business-overview?' + q + '&v=2&days=30&asOf=' + encodeURIComponent(overview.asOf), 200)).data;
  assert.ok(after.metrics.find(row => row.id === 'publication-records').value < prior);
  await h.client(2, 'locked_then_revoked_parent', base + '/marketing-tasks/' + recordId + '?' + q, 403);
  await dropFixture(); pass(stage);

  stage = 'disabled-account-and-old-session-401';
  await setAssignment(true, 'assign_for_disable');
  const [original] = await rows('SELECT status,token_version FROM member_user WHERE id=$1 AND deleted_at IS NULL', [user]);
  assert.equal(original.status, 'active');
  await h.setActorStatus(2, 'disabled', 'disable_assignee'); disabled = true;
  const [changed] = await rows('SELECT status,token_version FROM member_user WHERE id=$1', [user]);
  assert.equal(changed.status, 'disabled'); assert.ok(changed.token_version > original.token_version);
  await h.client(2, 'disabled_task', base + '/marketing-tasks/' + recordId + '?' + q, 401);
  await h.client(2, 'disabled_overview', base + '/business-overview?' + q + '&v=2', 401);
  await h.setActorStatus(2, 'active', 'reenable_assignee'); disabled = false;
  await h.client(2, 'old_session_after_reenable', base + '/business-overview?' + q + '&v=2', 401);
  await setAssignment(false, 'remove_disabled_fixture'); pass(stage);
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
finally {
  try {
    await dropFixture();
    if (membership) assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [membership.id, membership.marker, membership.old_updated])).rowCount, 1);
    if (disabled) await h.setActorStatus(2, 'active', 'cleanup_reenable');
    await setAssignment(false, 'cleanup_assignment');
    assert.equal((await rows('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [recordId, user])).length, 0);
    assert.equal((await rows('SELECT 1 FROM pg_proc WHERE proname=$1', [triggerName])).length, 0);
    cleanup.push({ name: 'own-trigger-function-and-pretest-assignment-active-state', status: 'RESTORED', oldSessionsRemainRevoked: true });
  } catch { checks.push({ name: 'cleanup-required', status: 'FAIL' }); process.exitCode = 1; }
  const result = { status: checks.some(row => row.status === 'FAIL') ? 'FAIL' : 'PASS', stage, checks, requests: h.requests, cleanup,
    newModelRequests: 0, actualLayer: 'original test DB, actual HTTP, original AuditLog and account owner',
    inheritedBeforeCohortRace: 'B9-overview-locks original cohort source unchanged; this run adds actual v2 after-cohort race' };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B12-business-denials.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, stage, checks: checks.length, requests: h.requests.length, newModelRequests: 0 }));
}
