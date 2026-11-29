// Explicit coordinator acceptance over real HTTP and the original guarded test database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const base = '/client/plugins/ai-itrade', check = [], cleanups = [];
const query = (sql, args = []) => h.sql(sql, args).then(r => r.rows);
const idempotencyKey = () => 'b11_' + randomUUID().replaceAll('-', '');
let stage = 'preflight';
const pass = (name, value) => { stage = name; assert.ok(value, name); check.push({ name, status: 'PASS' }); };
const modelCounts = async () => (await query('SELECT (SELECT count(*)::int FROM ai_agent_run) AS runs,(SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations'))[0];
const campaignQuery = enterpriseId => '?' + new URLSearchParams({ enterpriseId, page: '1', pageSize: '20' });
const detailQuery = campaignId => '?' + new URLSearchParams({ enterpriseId: a.id, campaignId });
let modelBefore;
const references = {};
try {
  stage = 'ready'; await h.anonymous('ready', '/ready', 200);
  modelBefore = await modelCounts();
  for (const actor of [0, 1, 2, 4]) await h.login(actor);
  const [source] = await query(`SELECT g.id AS "generationId",g.record_id AS "taskId",g.result_revision AS "resultRevision"
    FROM ai_itrade_marketing_generation g JOIN ai_itrade_marketing_task t ON t.record_id=g.record_id AND t.revision=g.source_revision
    JOIN ai_itrade_scoped_record r ON r.id=g.record_id AND r.project_id=g.project_id AND r.enterprise_id=g.enterprise_id
    WHERE g.project_id=$1 AND g.enterprise_id=$2 AND g.workspace_id=$3 AND g.status='succeeded' AND g.result_revision>0
      AND r.status='active' AND r.synthetic=true AND r.owner_member_id<>$4
      AND NOT EXISTS(SELECT 1 FROM ai_itrade_record_assignment x WHERE x.record_id=r.id AND x.member_id=$4)
    ORDER BY g.created_at DESC LIMIT 1`, [h.projectId, a.id, a.workspaceId, h.actor(2).id]);
  pass('saved-current-real-generation-source', !!source);
  let counter = 0;
  async function create(actor, label) {
    const result = await h.client(actor, 'create_' + label, base + '/campaigns', 201, { method: 'POST', body: {
      enterpriseId: a.id, ...source, idempotencyKey: idempotencyKey(),
      template: { heading: 'B11 合成审核 ' + label, body: '本活动仅用于隔离测试，不代表真实客户或外部发布。', ctaText: '提交合成咨询' },
    } });
    const c = result.data.campaign; pass('real-draft-' + label, c.revision === 1 && c.status === 'draft');
    return c;
  }
  async function submit(actor, c, label) {
    return (await h.client(actor, 'submit_' + label, base + '/campaign-reviews', 201, { method: 'POST', body: {
      enterpriseId: a.id, campaignId: c.id, expectedRevision: c.revision, idempotencyKey: idempotencyKey(),
    } })).data;
  }
  const body = (c, decision = 'approved', key = idempotencyKey()) => ({ enterpriseId: a.id, campaignId: c.id,
    expectedRevision: c.revision, expectedDecisionRevision: 0, decision, reason: '已由另一合成企业身份核对准确保存版本。', idempotencyKey: key });
  async function decide(actor, c, review, expected, payload = body(c)) {
    return (await h.client(actor, 'decide_' + (++counter), base + '/campaign-reviews/' + review.id + '/decision', expected,
      { method: 'POST', body: payload })).data;
  }
  await h.anonymous('anonymous_review_list', base + '/campaign-reviews' + campaignQuery(a.id), 401);
  const happy = await create(1, 'happy'), application = await submit(1, happy, 'happy');
  pass('pending-current-source-bound', application.current && application.status === 'pending' && application.campaignRevision === 1);
  await decide(1, happy, application, 403);
  await h.client(2, 'other_user_review', base + '/campaign-reviews/' + application.id + detailQuery(happy.id), 403);
  await h.client(4, 'cross_enterprise_review', base + '/campaign-reviews' + campaignQuery(a.id), 403);
  await h.client(0, 'forged_enterprise_binding', base + '/campaign-reviews/' + application.id + '?' + new URLSearchParams({ enterpriseId: b.id, campaignId: happy.id }), 404);
  const decisionBody = body(happy), approved = await decide(0, happy, application, 201, decisionBody);
  pass('independent-approval', approved.status === 'approved' && approved.decision.reviewerMemberId === h.actor(0).id && approved.submittedByMemberId === h.actor(1).id);
  const replay = await decide(0, happy, application, 201, decisionBody);
  pass('same-decision-idempotent', replay.id === approved.id && replay.decisionRevision === 1);
  await decide(0, happy, application, 409);
  references.approved = { campaign: happy, review: approved };

  const own = await create(0, 'self'), ownReview = await submit(0, own, 'self');
  await decide(0, own, ownReview, 403);
  pass('explicit-review-grant-still-cannot-self-approve', !(await query('SELECT 1 FROM ai_itrade_campaign_review_decision WHERE review_id=$1', [ownReview.id])).length);

  const returnedCampaign = await create(1, 'returned'), returnedReview = await submit(1, returnedCampaign, 'returned');
  const returned = await decide(0, returnedCampaign, returnedReview, 201, body(returnedCampaign, 'returned'));
  pass('return-is-persistent-decision', returned.status === 'returned');
  await h.client(1, 'resubmit_same_returned_version', base + '/campaign-reviews', 409, { method: 'POST', body: {
    enterpriseId: a.id, campaignId: returnedCampaign.id, expectedRevision: 1, idempotencyKey: idempotencyKey(),
  } });

  const stale = await create(1, 'stale'), staleReview = await submit(1, stale, 'stale');
  await h.client(1, 'edit_after_submit', base + '/campaigns/' + stale.id, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedRevision: 1, template: { heading: 'B11 已修改的合成活动', body: '新版本需要重新审核。', ctaText: '合成咨询' },
  } });
  await decide(0, stale, staleReview, 409);
  const staleRead = (await h.client(1, 'stale_history_read', base + '/campaign-reviews/' + staleReview.id + detailQuery(stale.id), 200)).data;
  pass('old-application-immutable-and-no-longer-current', staleRead.current === false && staleRead.template.heading === 'B11 合成审核 stale');

  const { rows: [grant] } = await h.sql(`SELECT g.id,g.updated_at::text AS updated_at FROM client_workspace_role_permission g
    JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code='plugin.ai-itrade.campaign.review' AND g.deleted_at IS NULL`, [h.fixture.roles[0].id]);
  assert.ok(grant); const marker = new Date().toISOString(); let changed = false;
  try {
    stage = 'temporarily-revoke-only-new-review-grant';
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp,updated_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [grant.id, marker, grant.updated_at])).rowCount, 1); changed = true;
    const pending = await create(1, 'revoked'), r = await submit(1, pending, 'revoked');
    await decide(0, pending, r, 403);
    cleanups.push({ name: 'review-grant', status: 'RESTORE_REQUIRED' });
  } finally {
    if (changed) {
      assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL,updated_at=$3::timestamp WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at=$2::timestamp', [grant.id, marker, grant.updated_at])).rowCount, 1);
      cleanups.push({ name: 'review-grant', status: 'RESTORED_EXACT_PRETEST' });
    }
  }

  // Real PG write-once constraints, each rolled back on the original isolated target.
  for (const [table, column, key] of [['ai_itrade_campaign_review', 'id', application.id], ['ai_itrade_campaign_review_decision', 'review_id', application.id]]) {
    await withTestDatabase(async db => {
      await db.query('BEGIN');
      try { await assert.rejects(db.query(`UPDATE ${table} SET ${column}=${column} WHERE ${column}=$1`, [key]), error => error.code === '55000'); }
      finally { await db.query('ROLLBACK'); }
    });
    pass('immutable-' + table, true);
  }

  // Logout/relogin is genuine; original session invalidation is not simulated or bypassed.
  await h.client(0, 'logout_for_restore', '/client/auth/logout', 200, { method: 'POST' });
  await h.login(0, true);
  const restored = (await h.client(0, 'relogin_approved_read', base + '/campaign-reviews/' + approved.id + detailQuery(happy.id), 200)).data;
  pass('relogin-restores-approved-snapshot', restored.status === 'approved' && restored.templateHash === approved.templateHash);

  const scopeRequests = h.requests.filter(r => r.path.startsWith(base + '/campaign-reviews'));
  for (const req of scopeRequests) {
    const audits = await query("SELECT status,action,request_summary FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=$1", [req.correlationId]);
    pass('cid_' + req.name, audits.length === 1 && audits[0].status === (req.status < 400 ? 'success' : 'failed'));
  }
  assert.deepEqual(await modelCounts(), modelBefore); pass('no-model-runs-or-reservations-added', true);
  h.persist('B11-campaign-review-reference.json', references);
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-review-http.json'), JSON.stringify({ status: 'PASS', checks: check, requests: h.requests,
    cleanups, references, modelBefore, modelAfter: await modelCounts(), migrationCount: 52, mock: false }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: check.length, requests: h.requests.length, sourceTaskId: source.taskId, approvedCampaignId: happy.id, reviewId: approved.id }));
} catch (error) {
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-review-http-failed.json'), JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message,
    checks: check, requests: h.requests, cleanups }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message })); process.exitCode = 1;
}
