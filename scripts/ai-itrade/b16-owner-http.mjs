// Root-only original-owner acceptance. Exact synthetic state/fault transitions;
// actual grant mutations ONLY through original HTTP owner, no model calls.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB16RootHttp } from './b16-root-http.mjs';
import { withTestDatabase } from './test-database.mjs';
import { directory } from './test-config.mjs';
import { temporaryAuditFault, transaction } from './b11-publication-acceptance/temporary.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB16RootHttp(), refs = JSON.parse(readFileSync(resolve(directory, 'B16-client-refs.json'), 'utf8'));
assert.equal(refs.instanceId, h.binding.instanceId); assert.equal(refs.projectId, h.binding.projectId);
const a = h.fixture.enterprises.a, access = '/admin/plugins/ai-itrade/admin-access-review', client = '/client/plugins/ai-itrade';
const checks = [], cleanup = [], exact = operation => transaction(withTestDatabase, async db => {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))"); return operation(db);
});
const query = (sql, args = []) => h.sql(sql, args).then(r => r.rows), key = () => 'b16_' + randomUUID().replaceAll('-', '');
let stage = 'ready', number = 0;
async function send(name, actor, path, expected, method = 'GET', body) {
  const r = await h.http({ name: name + '_' + (++number), actor, path, method, ...(body === undefined ? {} : { body }) });
  assert.ok((Array.isArray(expected) ? expected : [expected]).includes(r.status), name + ': HTTP ' + r.status);
  return { ...r, data: r.envelope.data };
}
const pass = id => checks.push({ id, status: 'PASS', evidence: 'LIVE_ORIGINAL_HTTP_AND_GUARDED_SQL' });
const aq = '?enterpriseId=' + a.id;
async function create(targetKind, label) {
  return (await send('create_' + label, 'admins.requester', access + '/requests', 201, 'POST', {
    enterpriseId: a.id, targetSysUserId: h.fixture.admins[targetKind].id, reason: 'B16 纯合成原owner专项 ' + label, idempotencyKey: key(),
  })).data;
}
const decision = (r, choice = 'approve', idempotencyKey = key()) => ({ expectedRevision: r.revision, decision: choice, reason: 'B16 独立合成审核专项验证。', idempotencyKey });
const decide = (r, body, expected = 201, label = 'decision') => send(label, 'admins.reviewer', access + '/requests/' + r.id + '/decision' + aq, expected, 'POST', body);
async function revoke(kind, label) {
  const targetId = h.fixture.admins[kind].id;
  const rows = (await send(label + '_original_list', 'admins.requester', '/admin/workspaces/' + a.workspaceId + '/admin-grants?page=1&pageSize=100', 200)).data;
  const row = rows.items.find(row => row.user.id === targetId); assert.ok(row);
  if (row.grant?.status === 'active') {
    assert.equal(row.grant.mode, 'read');
    await send(label + '_original_revoke', 'admins.requester', '/admin/workspaces/' + a.workspaceId + '/admin-grants/' + targetId, 200, 'PATCH', { mode: null, expectedVersion: row.grant.version });
  }
  cleanup.push({ name: label, status: row.grant ? 'REVOKED_ORIGINAL_CAS_HISTORY_RETAINED' : 'NOT_CREATED' });
}
const mutable = {
  sys_user: { real_name: 'text', status: '"UserStatus"', token_version: 'integer' },
  sys_role: { role_code: 'text', status: 'text' },
  admin_auth_session: { revoked_at: 'timestamp', expires_at: 'timestamp' },
  client_workspace_role_permission: { deleted_at: 'timestamp' },
  client_workspace_membership: { disabled_at: 'timestamp' },
  ai_knowledge_document: { status: 'text' },
};
async function temporaryField(table, id, field, value, operation) {
  const type = mutable[table]?.[field]; assert.ok(type); assert.match(id, /^[A-Za-z0-9_-]{1,128}$/);
  let old, changed = false;
  try {
    await exact(async db => {
      const row = (await db.query(`SELECT ${field}::text AS value FROM public.${table} WHERE id=$1 FOR UPDATE`, [id])).rows; assert.equal(row.length, 1); old = row[0].value;
      assert.notEqual(old, value === null ? null : String(value));
      assert.equal((await db.query(`UPDATE public.${table} SET ${field}=$2::${type} WHERE id=$1 AND ${field} IS NOT DISTINCT FROM $3::${type} RETURNING id`, [id, value, old])).rowCount, 1); changed = true;
    });
    return await operation();
  } finally {
    if (changed) {
      await exact(async db => assert.equal((await db.query(`UPDATE public.${table} SET ${field}=$2::${type} WHERE id=$1 AND ${field} IS NOT DISTINCT FROM $3::${type} RETURNING id`, [id, old, value])).rowCount, 1, 'Exact temporary marker only'));
      cleanup.push({ name: table + '.' + field, status: 'RESTORED_EXACT_PRETEST' });
    }
  }
}
const counts = () => query('SELECT (SELECT count(*)::int FROM ai_agent_run) AS runs,(SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations');
let before;
try {
  await send('ready', 'anonymous', '/ready', 200); before = await counts();
  stage = 'admin-source-drift';
  const r = await create('staleTarget', 'source_drift');
  for (const [field, value, expected] of [['real_name', 'B16 临时来源名称', 409], ['token_version', 7, 409], ['status', 'disabled', 404]]) {
    await temporaryField('sys_user', h.fixture.admins.staleTarget.id, field, value, async () => {
      await decide(r, decision(r), expected, 'target_' + field + '_approve');
      await decide(r, decision(r, 'return'), expected, 'target_' + field + '_return');
    });
  }
  await send('injected_mode', 'admins.requester', access + '/requests', 400, 'POST', { enterpriseId: a.id,
    targetSysUserId: h.fixture.admins.faultTarget.id, reason: '原DTO拒绝伪造权限', idempotencyKey: key(), mode: 'manage' });
  pass(stage);

  stage = 'admin-applicant-drift';
  const role = (await query('SELECT r.id FROM sys_role r JOIN sys_user_role g ON g.role_id=r.id WHERE g.user_id=$1', [h.fixture.admins.requester.id]))[0]; assert.ok(role);
  await temporaryField('sys_role', role.id, 'role_code', 'itrade-b16-temporary-authority', async () => {
    await decide(r, decision(r), 409, 'changed_applicant_authority_approve');
    await decide(r, decision(r, 'return'), 409, 'changed_applicant_authority_return');
  });
  await temporaryField('sys_role', role.id, 'status', 'disabled', async () => {
    await decide(r, decision(r), 403, 'applicant_role_disabled');
  });
  const session = (await query('SELECT applicant_session_id AS id FROM ai_itrade_admin_access_request WHERE id=$1', [r.id]))[0];
  await temporaryField('admin_auth_session', session.id, 'revoked_at', new Date().toISOString(), async () => {
    await decide(r, decision(r), 401, 'applicant_session_revoked_approve');
    await decide(r, decision(r, 'return'), 401, 'applicant_session_revoked_return');
  });
  await temporaryField('sys_user', h.fixture.admins.requester.id, 'token_version', 7, async () => {
    await decide(r, decision(r), 401, 'applicant_token_version_changed');
  });
  pass(stage);

  stage = 'admin-clock-boundaries';
  // A real earlier 900s original session expires naturally while integration runs.
  const expired = (await query(`SELECT r.id,r.revision,r.decision_key,r.decision_reason,s.issued_at,s.expires_at,
    extract(epoch FROM (s.expires_at-s.issued_at)) AS lifetime FROM ai_itrade_admin_access_request r
    JOIN admin_auth_session s ON s.id=r.applicant_session_id WHERE r.project_id=$1 AND r.state='returned'
      AND r.reviewer_sys_user_id=$2 AND s.expires_at<=clock_timestamp() ORDER BY r.created_at LIMIT 1`, [h.binding.projectId, h.fixture.admins.reviewer.id]))[0];
  assert.ok(expired, 'Natural original 900s expiry not reached; do not claim it'); assert.ok(Number(expired.lifetime) >= 899 && Number(expired.lifetime) <= 901);
  await decide({ id: expired.id }, { expectedRevision: 1, decision: 'return', reason: expired.decision_reason, idempotencyKey: expired.decision_key }, 401, 'naturally_expired_original_session_replay');
  const clockRequest = await create('faultTarget', 'post_audit_clock'), body = decision(clockRequest);
  const app = (await query('SELECT applicant_session_id AS id FROM ai_itrade_admin_access_request WHERE id=$1', [clockRequest.id]))[0];
  const fn = 'b16_clock_' + randomUUID().replaceAll('-', '').slice(0, 24), name = 'clock_after_success_audit_' + (number + 1), cid = h.correlationId(name);
  assert.match(fn, /^b16_clock_[a-f0-9]{24}$/); assert.match(cid, /^[A-Za-z0-9_-]{1,128}$/); assert.match(app.id, /^[a-f0-9-]{36}$/);
  let installed = false;
  try {
    await exact(async db => {
      assert.equal((await db.query('SELECT oid FROM pg_proc WHERE proname=$1', [fn])).rowCount, 0);
      await db.query(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.module='ai-itrade-admin' AND NEW.action='access-review.decision' AND NEW.status='success'
          AND NEW.request_summary->>'correlationId'='${cid}' THEN
          UPDATE public.admin_auth_session SET expires_at=clock_timestamp()-interval '1 second' WHERE id='${app.id}';
        END IF; RETURN NEW; END $$`);
      await db.query(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`); installed = true;
    });
    const out = await h.http({ name, actor: 'admins.reviewer', method: 'POST', path: access + '/requests/' + clockRequest.id + '/decision' + aq, body });
    number++; assert.equal(out.status, 401);
    const unchanged = (await query('SELECT state,revision FROM ai_itrade_admin_access_request WHERE id=$1', [clockRequest.id]))[0]; assert.equal(unchanged.state, 'pending'); assert.equal(unchanged.revision, 1);
    assert.equal((await query('SELECT 1 FROM admin_workspace_grant WHERE project_id=$1 AND workspace_id=$2 AND sys_user_id=$3', [h.binding.projectId, a.workspaceId, h.fixture.admins.faultTarget.id])).length, 0);
    assert.equal((await query('SELECT 1 FROM admin_auth_session WHERE id=$1 AND expires_at>clock_timestamp()', [app.id])).length, 1, 'Clock mutation rolled back with grant/decision/success audits');
    assert.equal((await query("SELECT 1 FROM audit_log WHERE status='success' AND request_summary->>'correlationId'=$1", [cid])).length, 0);
  } finally {
    if (installed) await exact(async db => { await db.query(`DROP TRIGGER ${fn} ON public.audit_log`); await db.query(`DROP FUNCTION public.${fn}()`); });
    cleanup.push({ name: 'post-success-audit-clock', status: installed ? 'REMOVED_EXACT' : 'NOT_CREATED' });
  }
  pass(stage);

  stage = 'admin-concurrent-decisions';
  const race = await create('staleTarget', 'concurrent'), first = decision(race), second = decision(race);
  const results = await Promise.all([decide(race, first, [201, 409], 'race_approve_a'), decide(race, second, [201, 409], 'race_approve_b')]);
  assert.deepEqual(results.map(v => v.status).sort(), [201, 409]);
  assert.equal((await query('SELECT 1 FROM admin_workspace_grant WHERE project_id=$1 AND workspace_id=$2 AND sys_user_id=$3 AND mode=$4 AND status=$5', [h.binding.projectId, a.workspaceId, h.fixture.admins.staleTarget.id, 'read', 'active'])).length, 1);
  await decide(r, decision(r), 409, 'older_original_target_grant_changed');
  await revoke('staleTarget', 'concurrent_created_grant'); pass(stage);

  stage = 'original-audit-rollback';
  for (const module of ['client-workspaces', 'ai-itrade-admin']) {
    const request = await create('faultTarget', 'audit_' + module), suffix = 'audit_fault_' + module.replaceAll('-', '_') + '_' + (number + 1), fault = temporaryAuditFault(withTestDatabase, [h.correlationId(suffix)], cleanup, { module });
    try {
      await fault.install(); const out = await h.http({ name: suffix, actor: 'admins.reviewer', method: 'POST', path: access + '/requests/' + request.id + '/decision' + aq, body: decision(request) }); number++;
      assert.equal(out.status, 503);
      assert.equal((await query('SELECT state FROM ai_itrade_admin_access_request WHERE id=$1', [request.id]))[0].state, 'pending');
      assert.equal((await query('SELECT 1 FROM admin_workspace_grant WHERE project_id=$1 AND workspace_id=$2 AND sys_user_id=$3', [h.binding.projectId, a.workspaceId, h.fixture.admins.faultTarget.id])).length, 0);
    } finally { await fault.remove(); }
  }
  for (const kind of ['marketing', 'knowledge']) {
    const suffix = 'client_audit_fault_' + kind + '_' + (number + 1), fault = temporaryAuditFault(withTestDatabase, [h.correlationId(suffix)], cleanup);
    const r = refs[kind].stale, path = kind === 'marketing' ? client + '/campaign-reviews/' : client + '/knowledge-sharing/requests/';
    const body = kind === 'marketing' ? { enterpriseId: a.id, campaignId: r.campaignId, expectedRevision: 1, expectedDecisionRevision: 0,
      decision: 'approved', reason: '合成审计回滚', idempotencyKey: key() } : { enterpriseId: a.id, expectedRevision: 1, decision: 'approve', reason: '合成审计回滚' };
    try { await fault.install(); const out = await h.http({ name: suffix, actor: kind === 'marketing' ? 'clients.marketingReviewer' : 'clients.knowledgeReviewer', method: 'POST', path: path + r.id + '/decision', body }); number++;
      assert.equal(out.status, 503);
    } finally { await fault.remove(); }
    const data = (await send('client_audit_rollback_reread_' + kind, kind === 'marketing' ? 'clients.marketingReviewer' : 'clients.knowledgeReviewer', path + r.id + aq + (kind === 'marketing' ? '&campaignId=' + r.campaignId : ''), 200)).data;
    assert.equal(data.status, 'pending');
  }
  pass(stage);

  stage = 'client-current-authority';
  for (const [kind, code, who] of [['marketing', 'plugin.ai-itrade.campaign.review', 'clients.marketingReviewer'], ['knowledge', 'plugin.ai-itrade.knowledge-sharing.review', 'clients.knowledgeReviewer'], ['knowledge', 'workspace.knowledge.query', 'clients.knowledgeReviewer']]) {
    const id = h.fixture.clients[who.split('.')[1]].id, grant = (await query(`SELECT g.id FROM client_workspace_role_permission g
      JOIN client_workspace_permission p ON p.id=g.permission_id JOIN client_workspace_membership m ON m.role_id=g.role_id
      WHERE m.workspace_id=$1 AND m.member_id=$2 AND p.code=$3 AND g.deleted_at IS NULL`, [a.workspaceId, id, code]))[0]; assert.ok(grant);
    await temporaryField('client_workspace_role_permission', grant.id, 'deleted_at', new Date().toISOString(), async () => {
      const ref = refs[kind].stale, path = kind === 'marketing' ? client + '/campaign-reviews/' : client + '/knowledge-sharing/requests/';
      await send('client_permission_revoked_' + kind + '_' + code.split('.').at(-1), who, path + ref.id + '/decision', 403, 'POST', kind === 'marketing'
        ? { enterpriseId: a.id, campaignId: ref.campaignId, expectedRevision: 1, expectedDecisionRevision: 0, decision: 'approved', reason: '撤权后拒绝', idempotencyKey: key() }
        : { enterpriseId: a.id, expectedRevision: 1, decision: 'approve', reason: '撤权后拒绝' });
    });
  }
  const member = (await query('SELECT id FROM client_workspace_membership WHERE workspace_id=$1 AND member_id=$2 AND disabled_at IS NULL', [a.workspaceId, h.fixture.clients.knowledgeReviewer.id]))[0]; assert.ok(member);
  await temporaryField('client_workspace_membership', member.id, 'disabled_at', new Date().toISOString(), async () => {
    await send('knowledge_member_disabled', 'clients.knowledgeReviewer', client + '/knowledge-sharing/requests/' + refs.knowledge.stale.id + aq, 403);
  });
  pass(stage);

  stage = 'knowledge-exact-version';
  const k = refs.knowledge.stale, path = client + '/knowledge-sharing/requests/' + k.id;
  const sourceBefore = (await send('saved_v1_before_private_v2', 'clients.knowledgeReviewer', path + aq, 200)).data;
  await send('private_v2_by_original_author', 'clients.author', client + '/enterprise-knowledge/documents/' + k.documentId, 200, 'PATCH', {
    enterpriseId: a.id, expectedUpdatedAt: k.updatedAt, content: sourceBefore.source.content + '\nB16 私有新草稿V2，不能替换本次审核的V1。',
  });
  const after = (await send('saved_v1_after_private_v2', 'clients.knowledgeReviewer', path + aq, 200)).data;
  assert.deepEqual(after.source, sourceBefore.source); assert.equal(after.sourceRevision, 1);
  await send('approve_exact_saved_v1', 'clients.knowledgeReviewer', path + '/decision', 201, 'POST', { enterpriseId: a.id, expectedRevision: 1, decision: 'approve', reason: '独立核对准确V1，不发布V2。' });
  await temporaryField('ai_knowledge_document', k.documentId, 'status', 'disabled', async () => {
    await send('disabled_source_history_denied', 'clients.knowledgeReviewer', path + aq, [403, 404]);
  });
  pass(stage);

  stage = 'sql-audit-and-model-accounting';
  const genericName = 'generic_denial_audit_' + (number + 1), targetId = h.fixture.admins.faultTarget.id;
  const out = await h.http({ name: genericName, actor: 'admins.requester', method: 'PATCH', path: '/admin/workspaces/' + a.workspaceId + '/admin-grants/' + targetId,
    body: { mode: 'read', expectedVersion: null } }); number++; assert.equal(out.status, 403);
  const audits = await query("SELECT module,action,status,request_summary->>'reasonCode' AS reason FROM audit_log WHERE request_summary->>'correlationId'=$1", [out.correlationId]);
  assert.ok(audits.some(v => v.module === 'client-workspaces' && v.action === 'workspace_admin_grant_rejected' && v.status === 'failed' && v.reason === 'REVIEW_REQUIRED'));
  for (const table of ['ai_itrade_admin_access_request', 'ai_itrade_campaign_review', 'ai_itrade_knowledge_share_request']) {
    assert.ok((await query('SELECT 1 FROM pg_trigger WHERE tgrelid=$1::regclass AND NOT tgisinternal', ['public.' + table])).length > 0);
  }
  assert.deepEqual(await counts(), before); pass(stage);
  const result = { status: 'PASS', sourceSha: 'SEE_ACTUAL_RUNTIME', checks, cleanup, requests: h.calls, modelBefore: before, modelAfter: await counts(), newModelRequests: 0,
    naturalExpiry: { observed: true, seconds: Number(expired.lifetime) }, finalClock: 'REAL_POST_SUCCESS_AUDIT_ROLLBACK_PLUS_TARGET_LAST_AWAIT_TEST' };
  h.persist('B16-owner-http.json', result); writeFileSync(resolve(h.binding.repository, '.artifacts/itrade-test/B16-owner-http.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.calls.length, newModelRequests: 0, cleanup: cleanup.length }));
} catch (error) {
  h.persist('B16-owner-http-failure.json', { status: 'FAIL', stage, checks, cleanup, requests: h.calls });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code || error.message?.split('\n')[0] })); process.exitCode = 1;
} finally {
  // Never regrant or restore a historically revoked target.
  await revoke('staleTarget', 'final_original_grant_cleanup').catch(() => { process.exitCode = 1; });
}
