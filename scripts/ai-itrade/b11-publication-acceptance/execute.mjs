import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPublic, assertReceived, executionPolicy, finalStatus, readCsv, stages } from './contract.mjs';
import { temporaryAssignment, temporaryAuditFault } from './temporary.mjs';

const base = '/client/plugins/ai-itrade', publicBase = '/public/plugins/ai-itrade/campaigns';
const key = () => 'b11v_' + randomUUID().replaceAll('-', '');
const qs = values => '?' + new URLSearchParams(values);
const safeError = error => /^ORIGINAL_RATE_LIMIT_[A-Za-z0-9_.:-]{1,80}$/.test(error?.message ?? '') ? error.message
  : /^[A-Z0-9_]{1,80}$/.test(error?.code ?? '') ? error.code : 'B11_ACCEPTANCE_ASSERTION_OR_RUNTIME_FAILURE';

/** Called only by main after exact --execute validation. Importing this module also has no runtime effects. */
export async function execute() {
  const report = { status: 'FAIL', stage: 'load-original-runtime', mock: false, startedAt: new Date().toISOString(),
    policy: executionPolicy, checks: stages.map(name => ({ name, status: 'NOT_RUN' })), requests: [], cleanup: [],
    evidence: {}, retained: executionPolicy.retained, scope: 'coordinator-approved-publication-and-lead-http-plan',
    notRun: [{ name: 'original-marketing-task-or-result-source-invalidation', status: 'NOT_RUN',
      reason: 'Coordinator msg_b65131e37c44: preserve existing source and approved reference; requires a separate independent real source.',
      priorEvidence: 'B candidate 73247b5: campaign-publication.test.ts public read/source-binding and uniform-404 target tests; substituted transactions, not real HTTP.' },
    { name: 'browser-and-provider-model-acceptance', status: 'NOT_RUN', reason: 'Outside this tool and this worker authorization.' }] };
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const undo = []; let failure, h, withTestDatabase, modelBefore;
  const check = async (name, operation) => {
    report.stage = name;
    try { await operation(); report.checks.find(c => c.name === name).status = 'PASS'; }
    catch (error) { report.checks.find(c => c.name === name).status = 'FAIL'; throw error; }
  };
  try {
    const runtime = await import('../b9-test-http.mjs');
    ({ withTestDatabase } = await import('../test-database.mjs'));
    h = await runtime.createB9TestHttp(); assert.equal(h.root, root); report.requests = h.requests;
    const a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
    assert.equal(a.synthetic, true); assert.equal(b.synthetic, true); assert.notEqual(a.id, b.id);
    const query = (statement, parameters = []) => h.sql(statement, parameters).then(result => result.rows);
    const counts = async () => (await query(`SELECT (SELECT count(*)::int FROM ai_agent_run) AS runs,
      (SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations`))[0];
    const scope = qs({ enterpriseId: a.id }), page = qs({ enterpriseId: a.id, page: '1', pageSize: '100' });
    const pubQuery = campaignId => qs({ enterpriseId: a.id, campaignId });
    const client = async (actor, name, path, expected = 200, options) => (await h.client(actor, name, base + path, expected, options)).data;
    const post = (actor, name, path, body, expected = 201) => client(actor, name, path, expected, { method: 'POST', body });
    const patch = (actor, name, path, body, expected = 200) => client(actor, name, path, expected, { method: 'PATCH', body });
    const publicGet = (name, slug, expected = 200) => h.anonymous(name, publicBase + '/' + slug, expected);
    const submit = (name, publication, body, expected = 201) => h.anonymous(name, publicBase + '/' + publication.publicSlug + '/leads', expected, { method: 'POST', body });
    const auditFaultNames = new Set(['fault_publish', 'fault_lead', 'fault_update']);
    const campaigns = []; let source, happy, published, pending, returned, stale, lead, saved;
    report.evidence.created = { campaignIds: campaigns, publicationIds: [] };
    const token = randomUUID().replaceAll('-', '');
    const email = 'b11v-' + token + '@example.test';
    const contact = { contactName: '=B11("synthetic")', email, consent: true,
      company: '+合成,"公司"', phone: '-123456', message: '@SUM(1,2)\n第二行,"合成"' };
    const note = '=SUM(1,2)\n跟进"已核对",合成';
    const noPublication = async campaign => assert.equal((await query('SELECT 1 FROM ai_itrade_campaign_publication WHERE campaign_id=$1', [campaign.id])).length, 0);
    async function create(label) {
      const template = { heading: 'B11 留资真实验收 ' + label, body: '仅隔离合成企业验收。文本包含 <b>字面内容</b>，不执行标记。', ctaText: '提交合成咨询' };
      const result = await post(1, 'create_' + label, '/campaigns', { enterpriseId: a.id, ...source, template, idempotencyKey: key() });
      const c = result.campaign;
      assert.equal(c.synthetic, true); assert.equal(c.revision, 1); assert.equal(c.status, 'draft');
      assert.equal(c.taskId, source.taskId); assert.equal(c.generationId, source.generationId); assert.deepEqual(result.template, template);
      campaigns.push(c.id); return { ...c, template };
    }
    async function review(campaign, label, decision) {
      const review = await post(1, 'review_' + label, '/campaign-reviews', { enterpriseId: a.id, campaignId: campaign.id,
        expectedRevision: campaign.revision, idempotencyKey: key() });
      assert.equal(review.status, 'pending'); assert.equal(review.current, true);
      if (!decision) return review;
      const decided = await post(0, 'decide_' + label, '/campaign-reviews/' + review.id + '/decision', {
        enterpriseId: a.id, campaignId: campaign.id, expectedRevision: campaign.revision, expectedDecisionRevision: 0,
        decision, reason: '本次标准合成活动由另一真实成员核对准确保存版本。', idempotencyKey: key(),
      });
      assert.equal(decided.status, decision); assert.equal(decided.decision.reviewerMemberId, h.actor(0).id);
      assert.equal(decided.submittedByMemberId, h.actor(1).id); assert.notEqual(h.actor(0).id, h.actor(1).id);
      return decided;
    }
    const publicationBody = (campaign, review, idempotencyKey = key()) => ({ enterpriseId: a.id, campaignId: campaign.id,
      reviewId: review.id, expectedRevision: campaign.revision, idempotencyKey });

    await check('ready', () => h.anonymous('ready', '/ready', 200));
    modelBefore = await counts(); report.evidence.modelBefore = modelBefore;
    await check('sessions-and-saved-source', async () => {
      // Original cache first. Four initial accounts plus at most one original expiry fallback during refresh.
      for (const actor of executionPolicy.actors) await h.login(actor);
      const { assertPrivatePath } = await import('../test-config.mjs');
      const referencePath = resolve(h.directory, 'B11-campaign-review-reference.json');
      assertPrivatePath(referencePath);
      const info = lstatSync(referencePath); assert.ok(info.isFile() && (info.mode & 0o077) === 0);
      const reference = JSON.parse(readFileSync(referencePath, 'utf8'));
      assert.equal(reference.instanceId, h.owner.instanceId); assert.equal(reference.projectId, h.projectId);
      const original = reference.approved;
      assert.ok(original?.campaign?.id && original?.review?.id);
      const current = await client(1, 'original_saved_campaign', '/campaigns/' + original.campaign.id + scope);
      const approved = await client(0, 'original_approved_review', '/campaign-reviews/' + original.review.id + pubQuery(original.campaign.id));
      assert.equal(approved.current, true); assert.equal(approved.status, 'approved');
      assert.equal(approved.campaignId, current.campaign.id); assert.equal(approved.campaignRevision, current.campaign.revision);
      assert.equal(approved.id, original.review.id); assert.equal(approved.templateHash, original.review.templateHash);
      assert.deepEqual(approved.template, current.template); assert.ok(current.sourceText.length > 0);
      source = { taskId: current.campaign.taskId, generationId: current.campaign.generationId, resultRevision: current.campaign.resultRevision };
      const rows = await query(`SELECT r.id FROM ai_itrade_scoped_record r
        JOIN ai_itrade_enterprise e ON e.id=r.enterprise_id AND e.project_id=r.project_id
        JOIN ai_itrade_marketing_task t ON t.record_id=r.id
        JOIN ai_itrade_marketing_generation g ON g.record_id=r.id AND g.project_id=r.project_id AND g.enterprise_id=r.enterprise_id
        JOIN ai_itrade_marketing_result_version v ON v.generation_id=g.id AND v.revision=g.result_revision
        WHERE r.id=$1 AND r.project_id=$2 AND r.enterprise_id=$3 AND e.workspace_id=$4 AND g.workspace_id=e.workspace_id
          AND r.kind='marketing-task' AND r.status='active' AND r.synthetic=true AND e.synthetic=true AND e.status='active'
          AND g.id=$5 AND g.result_revision=$6 AND g.source_revision=t.revision AND g.status='succeeded'
          AND r.owner_member_id<>$7 AND NOT EXISTS(SELECT 1 FROM ai_itrade_record_assignment x WHERE x.record_id=r.id AND x.member_id=$7)`,
      [source.taskId, h.projectId, a.id, a.workspaceId, source.generationId, source.resultRevision, h.actor(2).id]);
      assert.equal(rows.length, 1, 'B11_CURRENT_REAL_SOURCE_AND_UNASSIGNED_SYNTHETIC_PARENT_REQUIRED');
      report.evidence.source = { ...source, originalCampaignId: original.campaign.id, originalReviewId: original.review.id };
    });

    await check('publication-rejections', async () => {
      pending = await create('pending'); pending.review = await review(pending, 'pending');
      returned = await create('returned'); returned.review = await review(returned, 'returned', 'returned');
      await post(1, 'publish_pending_denied', '/campaign-publications', publicationBody(pending, pending.review), 409);
      await post(1, 'publish_returned_denied', '/campaign-publications', publicationBody(returned, returned.review), 409);
      await noPublication(pending); await noPublication(returned);
    });
    await check('publication-happy', async () => {
      happy = await create('happy'); happy.review = await review(happy, 'happy', 'approved');
      happy.publishBody = publicationBody(happy, happy.review);
      published = await post(1, 'publish_happy', '/campaign-publications', happy.publishBody);
      report.evidence.created.publicationIds.push(published.id);
      assert.equal(published.status, 'published'); assert.equal(published.revision, 1);
      assert.equal(published.reviewId, happy.review.id); assert.equal(published.campaignRevision, happy.revision);
      assert.deepEqual(published.template, happy.template); assert.match(published.publicSlug, /^[A-Za-z0-9_-]{32}$/);
      const replay = await post(1, 'publish_same_key', '/campaign-publications', happy.publishBody);
      assert.deepEqual(replay, published);
      await post(1, 'publish_changed_input', '/campaign-publications', { ...happy.publishBody, expectedRevision: 2 }, 409);
      await post(1, 'publish_same_review_new_key', '/campaign-publications', publicationBody(happy, happy.review), 409);
      assert.deepEqual(await client(1, 'publication_internal_read', '/campaign-publications/' + published.id + pubQuery(happy.id)), published);
      const list = await client(1, 'publication_internal_list', '/campaign-publications' + page);
      assert.ok(list.items.some(p => p.id === published.id));
    });
    await check('public-and-private-acl', async () => {
      const result = await publicGet('public_safe', published.publicSlug);
      assertPublic(result.data, published); assert.match(result.response.headers.get('cache-control') ?? '', /no-store/);
      await publicGet('public_unknown', 'z'.repeat(32), 404);
      await publicGet('public_invalid_slug', 'invalid', 404);
      await h.anonymous('anonymous_publications', base + '/campaign-publications' + page, 401);
      await h.anonymous('anonymous_leads', base + '/leads' + page, 401);
      await client(4, 'cross_publication_list', '/campaign-publications' + page, 403);
      await client(4, 'cross_lead_list', '/leads' + page, 403);
      await client(2, 'unassigned_publication', '/campaign-publications/' + published.id + pubQuery(happy.id), [403, 404]);
      await client(1, 'publication_forged_binding', '/campaign-publications/' + published.id + qs({ enterpriseId: b.id, campaignId: happy.id }), [403, 404]);
    });
    await check('form-validation', async () => {
      const invalid = [{ ...contact, contactName: '' }, { ...contact, email: 'invalid' },
        { ...contact, consent: false }, { ...contact, enterpriseId: b.id }];
      for (let i = 0; i < invalid.length; i++) await submit('invalid_form_' + i, published, invalid[i], 400);
      assert.equal((await query('SELECT 1 FROM ai_itrade_lead WHERE publication_id=$1', [published.id])).length, 0);
    });
    await check('concurrent-normalized-dedupe', async () => {
      // Drain BOTH requests before any cleanup; an unexpected status (including 429) terminates subsequent HTTP.
      const outcomes = await Promise.allSettled([
        submit('concurrent_email_upper', published, { ...contact, email: ' ' + email.toUpperCase() + ' ' }),
        submit('concurrent_email_lower', published, contact),
      ]);
      for (const outcome of outcomes) { if (outcome.status === 'rejected') throw outcome.reason; assertReceived(outcome.value.data); }
      const rows = await query('SELECT id,normalized_email FROM ai_itrade_lead WHERE publication_id=$1', [published.id]);
      assert.equal(rows.length, 1); assert.equal(rows[0].normalized_email, email); lead = rows[0];
      report.evidence.created.leadId = lead.id;
      const list = await client(1, 'leads_list', '/leads' + page);
      assert.equal(list.items.filter(l => l.id === lead.id).length, 1);
      const detail = await client(1, 'lead_initial_detail', '/leads/' + lead.id + scope);
      assert.equal(detail.lead.contactName, contact.contactName); assert.equal(detail.lead.email.toLowerCase(), email);
      assert.equal(detail.lead.sourceRecordId, source.taskId); assert.equal(detail.lead.publicationId, published.id);
      assert.equal(detail.lead.consent, true); assert.equal(detail.lead.revision, 1); assert.deepEqual(detail.changes, []);
      await h.anonymous('anonymous_lead_detail', base + '/leads/' + lead.id + scope, 401);
      await client(2, 'unassigned_lead_detail', '/leads/' + lead.id + scope, [403, 404]);
      await patch(2, 'unassigned_lead_update', '/leads/' + lead.id, { enterpriseId: a.id, expectedRevision: 1, status: 'closed', note: '' }, [403, 404]);
      await client(4, 'cross_lead_detail', '/leads/' + lead.id + scope, [403, 404]);
      await client(1, 'lead_forged_enterprise', '/leads/' + lead.id + qs({ enterpriseId: b.id }), [403, 404]);
    });
    await check('follow-up-cas', async () => {
      const body = { enterpriseId: a.id, expectedRevision: 1, status: 'contacted', note };
      saved = await patch(1, 'lead_follow_up', '/leads/' + lead.id, body);
      assert.equal(saved.lead.revision, 2); assert.equal(saved.lead.status, 'contacted'); assert.equal(saved.lead.note, note);
      assert.equal(saved.changes.length, 1); assert.equal(saved.changes[0].actorMemberId, h.actor(1).id);
      await patch(1, 'lead_stale_revision', '/leads/' + lead.id, { ...body, status: 'closed' }, 409);
      assert.deepEqual(await client(1, 'lead_refresh_after_conflict', '/leads/' + lead.id + scope), saved);
    });
    await check('duplicate-preserves-follow-up', async () => {
      assertReceived((await submit('duplicate_after_followup', published, { ...contact, email: email.toUpperCase(), contactName: '不同联系人不能覆盖', message: '不能覆盖首条' })).data);
      assert.deepEqual(await client(1, 'lead_after_duplicate', '/leads/' + lead.id + scope), saved);
      assert.equal((await query('SELECT 1 FROM ai_itrade_lead WHERE publication_id=$1', [published.id])).length, 1);
    });
    await check('current-session-read', async () => {
      // login() reuses the original cache and probes /me; only the original expiry fallback can log in again.
      await h.login(1);
      assert.ok(h.requests.filter(r => r.path === '/client/auth/login').length <= executionPolicy.maximumFreshLogins);
      assert.deepEqual(await client(1, 'current_session_lead', '/leads/' + lead.id + scope), saved);
      const refreshed = await client(1, 'refreshed_lead_list', '/leads' + page);
      assert.equal(refreshed.items.find(l => l.id === lead.id)?.revision, 2);
    });
    await check('csv-export', async () => {
      await client(2, 'user_export_denied', '/leads/export' + scope, 403);
      await client(4, 'cross_export_denied', '/leads/export' + scope, 403);
      const exported = await h.client(1, 'authorized_csv_json', base + '/leads/export' + scope, 200);
      assert.equal(exported.response.headers.get('content-disposition'), null);
      assert.equal(exported.data.enterpriseId, a.id); assert.equal(exported.data.filename, 'leads-' + a.id + '.csv');
      assert.equal(exported.data.contentType, 'text/csv;charset=utf-8');
      const rows = readCsv(exported.data.csv); assert.equal(rows.length - 1, exported.data.total);
      const row = rows.slice(1).find(cells => cells[0] === lead.id); assert.ok(row); assert.equal(row.length, 14);
      assert.equal(row[1], published.id); assert.equal(row[2], "'" + contact.contactName); assert.equal(row[3], saved.lead.email);
      assert.equal(row[4], "'" + contact.company); assert.equal(row[5], "'" + contact.phone); assert.equal(row[6], "'" + contact.message);
      assert.equal(row[7], 'contacted'); assert.equal(row[8], "'" + note); assert.equal(row[9], '2'); assert.equal(row[13], '是');
      report.evidence.export = { rows: exported.data.total, csvBytes: Buffer.byteLength(exported.data.csv), verifiedLeadId: lead.id };
    });
    await check('assignment-access-and-revocation', async () => {
      const assignment = temporaryAssignment(withTestDatabase, { projectId: h.projectId, enterpriseId: a.id,
        workspaceId: a.workspaceId, recordId: source.taskId, memberId: h.actor(2).id }, report.cleanup);
      undo.push(() => assignment.remove());
      await assignment.insert();
      try {
        assert.equal((await client(2, 'assigned_user_detail', '/leads/' + lead.id + scope)).lead.id, lead.id);
        assert.ok((await client(2, 'assigned_user_list', '/leads' + page)).items.some(l => l.id === lead.id));
        saved = await patch(2, 'assigned_user_followup', '/leads/' + lead.id, { enterpriseId: a.id, expectedRevision: 2, status: 'qualified', note: '已分派合成跟进' });
        assert.equal(saved.lead.revision, 3); assert.equal(saved.changes[0].actorMemberId, h.actor(2).id);
        await client(2, 'assigned_user_still_no_export', '/leads/export' + scope, 403);
      } finally { await assignment.remove(); }
      await client(2, 'revoked_user_detail', '/leads/' + lead.id + scope, [403, 404]);
      await patch(2, 'revoked_user_followup', '/leads/' + lead.id, { enterpriseId: a.id, expectedRevision: 3, status: 'closed', note: '' }, [403, 404]);
      await client(2, 'revoked_user_export', '/leads/export' + scope, 403);
      assert.ok(!(await client(2, 'revoked_user_list', '/leads' + page)).items.some(l => l.id === lead.id));
      assert.deepEqual(await client(1, 'operator_after_revocation', '/leads/' + lead.id + scope), saved);
    });
    await check('audit-rollback', async () => {
      stale = await create('stale'); stale.review = await review(stale, 'stale', 'approved');
      stale.publishBody = publicationBody(stale, stale.review);
      const fault = temporaryAuditFault(withTestDatabase, [...auditFaultNames].map(name => h.invocation + '_' + name), report.cleanup);
      undo.push(() => fault.remove()); await fault.install();
      try {
        await post(1, 'fault_publish', '/campaign-publications', stale.publishBody, 503);
        await noPublication(stale);
        await submit('fault_lead', published, { ...contact, email: 'fault-' + email }, 503);
        assert.equal((await query('SELECT 1 FROM ai_itrade_lead WHERE publication_id=$1', [published.id])).length, 1);
        await patch(1, 'fault_update', '/leads/' + lead.id, { enterpriseId: a.id, expectedRevision: 3, status: 'closed', note: '审计故障不可保存' }, 503);
        assert.deepEqual(await client(1, 'fault_followup_rolled_back', '/leads/' + lead.id + scope), saved);
        assert.equal((await query('SELECT 1 FROM ai_itrade_lead_change WHERE lead_id=$1', [lead.id])).length, 2);
      } finally { await fault.remove(); }
    });
    await check('withdrawal', async () => {
      const body = { enterpriseId: a.id, campaignId: happy.id, expectedPublicationRevision: 1, idempotencyKey: key() };
      const withdrawn = await post(1, 'withdraw_publication', '/campaign-publications/' + published.id + '/withdraw', body);
      assert.equal(withdrawn.status, 'withdrawn'); assert.equal(withdrawn.revision, 2); assert.ok(withdrawn.withdrawnAt);
      assert.deepEqual(await post(1, 'withdraw_same_key', '/campaign-publications/' + published.id + '/withdraw', body), withdrawn);
      await post(1, 'withdraw_stale_key', '/campaign-publications/' + published.id + '/withdraw', { ...body, idempotencyKey: key() }, 409);
      const replay = await post(1, 'publish_replay_cannot_reactivate', '/campaign-publications', happy.publishBody);
      assert.deepEqual(replay, withdrawn);
      await publicGet('withdrawn_public_404', published.publicSlug, 404);
      await submit('withdrawn_lead_404', published, { ...contact, email: 'withdrawn-' + email }, 404);
      assert.deepEqual(await client(1, 'withdrawn_history_read', '/leads/' + lead.id + scope), saved);
      assert.ok((await client(1, 'withdrawn_history_list', '/leads' + page)).items.some(l => l.id === lead.id));
      const historical = await client(1, 'withdrawn_history_export', '/leads/export' + scope);
      assert.ok(readCsv(historical.csv).some(row => row[0] === lead.id));
    });
    await check('stale-approved-version', async () => {
      const p = await post(1, 'stale_publish_after_fault_removed', '/campaign-publications', stale.publishBody);
      report.evidence.created.publicationIds.push(p.id);
      stale.publication = p;
      assertPublic((await publicGet('stale_before_edit_visible', p.publicSlug)).data, p);
      const changed = await patch(1, 'edit_published_campaign', '/campaigns/' + stale.id, { enterpriseId: a.id,
        expectedRevision: 1, template: { heading: '已编辑版本必须重新审核', body: '旧批准与公开链接均不再是当前版本。', ctaText: '合成咨询' } });
      assert.equal(changed.campaign.revision, 2);
      await publicGet('source_version_stale_404', p.publicSlug, 404);
      await submit('source_version_stale_lead_404', p, { ...contact, email: 'stale-' + email }, 404);
      await post(1, 'stale_approval_publish_denied', '/campaign-publications', { ...stale.publishBody, idempotencyKey: key() }, 409);
      const oldReview = await client(0, 'stale_approval_internal', '/campaign-reviews/' + stale.review.id + pubQuery(stale.id));
      assert.equal(oldReview.current, false); assert.equal(oldReview.status, 'approved');
      const original = report.evidence.source;
      const unchanged = await client(0, 'original_approval_still_current', '/campaign-reviews/' + original.originalReviewId + pubQuery(original.originalCampaignId));
      assert.equal(unchanged.current, true); assert.equal(unchanged.status, 'approved');
    });
    await check('sql-bindings-and-history', async () => {
      const publications = await query(`SELECT p.id,p.status,p.revision,p.campaign_id,p.review_id,p.published_by_member_id,
        p.project_id,p.enterprise_id,p.workspace_id,p.source_record_id,p.generation_id,p.campaign_revision,p.result_revision,p.synthetic,
        (p.template=v.template AND p.template=a.template AND p.template_hash=a.template_hash
          AND d.decision='approved' AND d.reviewer_member_id<>a.submitted_by_member_id
          AND d.reviewer_member_id<>a.created_by_member_id AND p.source_task_revision=a.source_task_revision
          AND p.result_revision=a.result_revision) AS accurate
        FROM ai_itrade_campaign_publication p JOIN ai_itrade_campaign_version v ON v.campaign_id=p.campaign_id AND v.revision=p.campaign_revision
        JOIN ai_itrade_campaign_review a ON a.id=p.review_id JOIN ai_itrade_campaign_review_decision d ON d.review_id=a.id
        WHERE p.campaign_id=ANY($1::text[])`, [campaigns]);
      assert.equal(publications.length, 2);
      for (const p of publications) {
        assert.equal(p.accurate, true); assert.equal(p.project_id, h.projectId); assert.equal(p.enterprise_id, a.id);
        assert.equal(p.workspace_id, a.workspaceId); assert.equal(p.source_record_id, source.taskId);
        assert.equal(p.generation_id, source.generationId); assert.equal(p.published_by_member_id, h.actor(1).id); assert.equal(p.campaign_revision, 1);
        assert.equal(p.result_revision, source.resultRevision); assert.equal(p.synthetic, true);
        assert.equal(p.review_id, p.campaign_id === happy.id ? happy.review.id : stale.review.id);
      }
      assert.equal(publications.find(p => p.id === published.id)?.status, 'withdrawn');
      assert.equal(publications.find(p => p.id === published.id)?.revision, 2);
      assert.equal(publications.find(p => p.id === stale.publication.id)?.status, 'published');
      assert.equal(publications.find(p => p.id === stale.publication.id)?.revision, 1);
      const rows = await query(`SELECT l.id,l.revision,l.status,l.normalized_email,l.normalization_version,
        (l.project_id=p.project_id AND l.enterprise_id=p.enterprise_id AND l.workspace_id=p.workspace_id
          AND l.campaign_id=p.campaign_id AND l.source_record_id=p.source_record_id AND l.synthetic=p.synthetic) AS accurate,
        (SELECT count(*)::int FROM ai_itrade_lead_change c WHERE c.lead_id=l.id) AS changes
        FROM ai_itrade_lead l JOIN ai_itrade_campaign_publication p ON p.id=l.publication_id WHERE p.campaign_id=ANY($1::text[])`, [campaigns]);
      assert.equal(rows.length, 1); assert.equal(rows[0].id, lead.id); assert.equal(rows[0].accurate, true);
      assert.equal(rows[0].normalized_email, email); assert.equal(rows[0].normalization_version, 1);
      assert.equal(rows[0].revision, 3); assert.equal(rows[0].changes, 2); assert.equal(rows[0].status, 'qualified');
      const changes = await query(`SELECT revision,status,actor_member_id,project_id,enterprise_id FROM ai_itrade_lead_change WHERE lead_id=$1 ORDER BY revision`, [lead.id]);
      assert.deepEqual(changes.map(c => [c.revision, c.status, c.actor_member_id]), [[2, 'contacted', h.actor(1).id], [3, 'qualified', h.actor(2).id]]);
      assert.ok(changes.every(c => c.project_id === h.projectId && c.enterprise_id === a.id));
      report.evidence.rows = { publications: publications.length, leads: rows.length, changes: changes.length };
      report.evidence.ids = { campaigns, publicationIds: publications.map(p => p.id), leadId: lead.id };
    });
    await check('cid-audit', async () => {
      const requests = h.requests.filter(r => r.path.startsWith(base + '/') || r.path.startsWith(publicBase + '/'));
      const audits = await query(`SELECT action,status,user_id,workspace_id,resource_id,request_summary,before_data,after_data
        FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=ANY($1::text[])`, [requests.map(r => r.correlationId)]);
      const summaries = [];
      for (const request of requests) {
        // Invalid public DTO/slug is rejected before publicAccess and therefore has no required owner audit.
        if (request.name.startsWith('invalid_form_') || request.name === 'public_invalid_slug') {
          summaries.push({ name: request.name, audit: 'PRE_TRANSACTION_VALIDATION' }); continue;
        }
        const rows = audits.filter(audit => audit.request_summary?.correlationId === request.correlationId);
        const status = request.status < 400 ? 'success' : 'failed';
        assert.ok(rows.some(row => row.status === status), 'B11_CID_AUDIT_REQUIRED_' + request.name);
        assert.ok(rows.every(row => row.status === status), 'B11_NO_COMMITTED_SUCCESS_FOR_FAILED_REQUEST_' + request.name);
        if (request.status < 400 && request.path.endsWith('/leads') && request.method === 'POST') {
          const submission = rows.filter(row => row.action === 'marketing-task.lead-submit'); assert.equal(submission.length, 1);
          assert.equal(submission[0].user_id, null); assert.equal(submission[0].resource_id, published.id);
          assert.equal(submission[0].workspace_id, a.workspaceId); assert.equal(submission[0].request_summary.projectId, h.projectId);
          assert.equal(submission[0].request_summary.enterpriseId, a.id);
        }
        if (request.status === 200 && request.method === 'PATCH' && request.path.startsWith(base + '/leads/')) {
          const followup = rows.filter(row => row.action === 'marketing-task.lead-follow-up'); assert.equal(followup.length, 1);
          assert.equal(followup[0].resource_id, lead.id);
        }
        summaries.push({ name: request.name, rows: rows.length, status, actions: rows.map(row => row.action) });
      }
      const serialized = JSON.stringify(audits);
      for (const privateText of [contact.contactName, email, contact.company, contact.message, note, '已分派合成跟进']) {
        assert.ok(!serialized.includes(JSON.stringify(privateText).slice(1, -1)), 'B11_CONTACT_OR_NOTE_LEAKED_TO_AUDIT');
      }
      report.evidence.audit = summaries;
    });
    await check('no-model-accounting', async () => {
      report.evidence.modelAfter = await counts(); assert.deepEqual(report.evidence.modelAfter, modelBefore);
    });
    report.stage = 'persist-private-reference';
    h.persist('B11-publication-acceptance-reference.json', { source: report.evidence.source, ...report.evidence.ids });
    report.stage = 'completed';
  } catch (error) {
    failure = safeError(error); report.error = failure; report.failedStage = report.stage;
    if (error?.message?.startsWith('ORIGINAL_RATE_LIMIT_')) report.rateLimit = {
      status: 429, retryAfter: error.message.slice('ORIGINAL_RATE_LIMIT_'.length), action: 'STOP_NO_RETRY',
    };
    report.errorSite = error?.stack?.split('\n').find(line => line.includes('/b11-publication-acceptance/'))?.trim().slice(0, 300);
  } finally {
    for (const remove of undo.reverse()) {
      try { await remove(); }
      catch (error) { failure ??= safeError(error); report.cleanupError = safeError(error); report.failedStage ??= 'cleanup'; }
    }
    if (h && modelBefore && !report.evidence.modelAfter) {
      try {
        const { rows: [after] } = await h.sql(`SELECT (SELECT count(*)::int FROM ai_agent_run) AS runs,
          (SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations`);
        report.evidence.modelAfter = after; assert.deepEqual(after, modelBefore);
      } catch (error) { failure ??= safeError(error); report.modelAccountingError = safeError(error); }
    }
    report.status = finalStatus(report.checks, report.cleanup, failure);
    report.finishedAt = new Date().toISOString();
    // Never serialize cookies, tokens, credentials, request bodies, full headers, or raw PG errors.
    const output = resolve(root, '.artifacts/itrade-test/B11-publication-acceptance.json');
    execFileSync('git', ['check-ignore', '--quiet', output], { cwd: root, stdio: 'ignore' });
    for (const path of [resolve(root, '.artifacts'), dirname(output), output]) assert.ok(!lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink());
    mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
    writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); chmodSync(output, 0o600);
  }
  return report;
}
