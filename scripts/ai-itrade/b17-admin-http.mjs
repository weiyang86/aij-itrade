// Root-only original publication/lead writers and real SysUser/grant read projections.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB16RootHttp } from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB16RootHttp(), a = h.fixture.enterprises.a, b = h.fixture.enterprises.b;
const base = '/client/plugins/ai-itrade', admin = '/admin/plugins/ai-itrade/campaign-leads', qs = '?enterpriseId=' + a.id;
const marker = 'b17_' + randomUUID().replaceAll('-', '').slice(0, 16), checks = [];
let stage = 'ready', temporary, refs;
const pass = name => checks.push({ name, status: 'PASS', evidence: 'LIVE_HTTP' });
async function send(name, actor, path, expected = 200, body, method) {
  const r = await h.http({ name, actor, path, method: method || (body ? 'POST' : 'GET'), body });
  assert.ok((Array.isArray(expected) ? expected : [expected]).includes(r.status), name + ': HTTP ' + r.status);
  if (r.status >= 400) assert.equal(r.envelope.data, null); return r.envelope.data;
}
const read = (name, path, expected = 200, actor = 'admins.nativeTarget') => send(name, actor, admin + path, expected);
try {
  await send('admin_ready', 'anonymous', '/ready');
  stage = 'original-business-fixture';
  const { directory } = await import('./test-config.mjs'), refPath = resolve(directory, 'B17-campaign-reference.json');
  if (existsSync(refPath)) refs = JSON.parse(readFileSync(refPath, 'utf8'));
  else {
    const source = (await h.sql(`SELECT g.id AS "generationId",g.record_id AS "taskId",g.result_revision AS "resultRevision"
      FROM ai_itrade_marketing_generation g JOIN ai_itrade_marketing_task t ON t.record_id=g.record_id AND t.revision=g.source_revision
      JOIN ai_itrade_scoped_record r ON r.id=g.record_id AND r.project_id=g.project_id AND r.enterprise_id=g.enterprise_id
      WHERE g.project_id=$1 AND g.enterprise_id=$2 AND g.workspace_id=$3 AND g.status='succeeded' AND g.result_revision>0
      AND r.status='active' AND r.synthetic=true ORDER BY g.created_at DESC LIMIT 1`, [h.binding.projectId, a.id, a.workspaceId])).rows[0];
    assert.ok(source);
    const campaign = (await send('b17_campaign', 'clients.applicant', base + '/campaigns', 201, {
      enterpriseId: a.id, ...source, idempotencyKey: marker + '_campaign',
      template: { heading: 'B17 合成活动台账', body: '纯合成验收活动。准确保存版本和独立批准；不向客户外发。', ctaText: '合成咨询' },
    })).campaign;
    const review = await send('b17_review', 'clients.applicant', base + '/campaign-reviews', 201,
      { enterpriseId: a.id, campaignId: campaign.id, expectedRevision: campaign.revision, idempotencyKey: marker + '_review' });
    await send('b17_decide', 'clients.marketingReviewer', base + '/campaign-reviews/' + review.id + '/decision', 201,
      { enterpriseId: a.id, campaignId: campaign.id, expectedRevision: campaign.revision, expectedDecisionRevision: 0,
        idempotencyKey: marker + '_decision', decision: 'approved', reason: 'B17 软件验收：不同原授权身份核对准确合成内容版本。' });
    const publication = await send('b17_publish', 'clients.applicant', base + '/campaign-publications', 201,
      { enterpriseId: a.id, campaignId: campaign.id, reviewId: review.id, expectedRevision: campaign.revision, idempotencyKey: marker + '_publication' });
    await send('b17_public', 'anonymous', '/public/plugins/ai-itrade/campaigns/' + publication.publicSlug);
    await send('b17_lead_submit', 'anonymous', '/public/plugins/ai-itrade/campaigns/' + publication.publicSlug + '/leads', 201,
      { contactName: 'B17 Synthetic Person', email: marker + '@example.test', phone: '+000-TEST-17', consent: true, message: 'Only a synthetic acceptance contact.' });
    const leads = await send('b17_original_leads', 'clients.applicant', base + '/leads' + qs + '&page=1&pageSize=100');
    const lead = leads.items.find(x => x.campaignId === campaign.id); assert.ok(lead);
    await send('b17_lead_followup', 'clients.applicant', base + '/leads/' + lead.id, 200,
      { enterpriseId: a.id, expectedRevision: lead.revision, status: 'contacted', note: 'B17 pure synthetic follow-up' }, 'PATCH');
    refs = { campaignId: campaign.id, taskId: source.taskId, publicationId: publication.id, reviewId: review.id, slug: publication.publicSlug, leadId: lead.id };
    h.persist('B17-campaign-reference.json', refs);
  }
  pass('original-campaign-independent-review-publication-visitor-lead-and-followup');
  stage = 'admin-authorized-queries';
  for (const kind of ['campaign', 'lead']) {
    const dir = await read('directory_' + kind, '/' + kind + '-enterprises'); assert.equal(dir.projectId, h.binding.projectId);
    assert.deepEqual(dir.enterprises.map(x => x.id), [a.id]);
  }
  const campaigns = await read('campaign_list', '/campaigns' + qs + '&page=1&pageSize=50');
  const leads = await read('lead_list', '/leads' + qs + '&campaignId=' + refs.campaignId + '&page=1&pageSize=1');
  assert.ok(campaigns.items.some(x => x.id === refs.campaignId)); assert.equal(leads.items.length, 1); assert.equal(leads.total, 1);
  const c = await read('campaign_detail', '/campaigns/' + refs.campaignId + qs);
  assert.equal(c.campaign.publication.currentValidity, 'valid'); assert.equal(c.campaign.publication.reviewId, refs.reviewId);
  assert.equal(c.campaign.review.decision, 'approved'); assert.match(c.template.heading, /B17/); assert.ok(c.sourceResult.text);
  const l = await read('lead_detail', '/leads/' + refs.leadId + qs);
  assert.equal(l.lead.status, 'contacted'); assert.equal(l.lead.maskedEmail, '***@***'); assert.equal(l.lead.maskedPhone, '***');
  const raw = JSON.stringify(l); for (const forbidden of ['@example.test', '+000-TEST-17', 'Synthetic Person', 'pure synthetic follow-up', 'dedup', 'publicSlug']) assert.ok(!raw.includes(forbidden));
  const count = Number((await h.sql(`SELECT count(*)::int n FROM ai_itrade_campaign c JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id
    WHERE c.project_id=$1 AND c.enterprise_id=$2 AND c.status='draft' AND r.status='active' AND r.kind='marketing-task'`, [h.binding.projectId, a.id])).rows[0].n);
  assert.equal(campaigns.total, count);
  assert.equal((await read('empty_campaign_page', '/campaigns' + qs + '&page=100000&pageSize=50')).items.length, 0);
  assert.equal((await read('empty_lead_filter', '/leads' + qs + '&campaignId=' + randomUUID())).total, 0);
  pass('explicit-grant-real-paging-sql-count-exact-source-versions-and-masked-lead-followup');
  stage = 'denials';
  await read('anonymous_directory', '/campaign-enterprises', 401, 'anonymous');
  await read('client_token_not_admin', '/campaign-enterprises', 401, 'clients.author');
  await read('no_feature', '/campaign-enterprises', 403, 'admins.outsider');
  await read('cross_enterprise', '/campaigns?enterpriseId=' + b.id, [403, 404]);
  await read('forged_campaign', '/campaigns/' + randomUUID() + qs, 404);
  await read('forged_lead', '/leads/' + randomUUID() + qs, 404);
  await read('no_export_route', '/leads/export' + qs, [400, 404]);
  // Remove only one of this batch's newly created test role links, restore its exact initial row in finally.
  const { stableId } = await import('./enterprise-fixtures/fixtures.mjs');
  const { owner } = (await import('./test-config.mjs')).loadTestState();
  const roleId = stableId(owner.instanceId, 'b17-admin-campaign-lead-role');
  for (const [remove, keep] of [['campaign', 'lead'], ['lead', 'campaign']]) {
    temporary = (await h.sql('SELECT rp.* FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.permission_code=$2',
      [roleId, 'plugin.ai-itrade.' + remove + '-ledger.view'])).rows[0]; assert.ok(temporary);
    assert.equal((await h.sql('DELETE FROM sys_role_permission WHERE id=$1 AND role_id=$2', [temporary.id, roleId])).rowCount, 1);
    await read('revoked_' + remove, '/' + remove + '-enterprises', 403);
    assert.equal((await read('independent_' + keep, '/' + keep + '-enterprises')).enterprises.length, 1);
    await h.sql('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [temporary.id, temporary.role_id, temporary.permission_id]); temporary = null;
  }
  pass('anonymous-client-identity-no-feature-cross-enterprise-forged-id-and-independent-feature-revocation');
  stage = 'current-publication-and-audit';
  await send('withdraw_original', 'clients.applicant', base + '/campaign-publications/' + refs.publicationId + '/withdraw', 201,
    { enterpriseId: a.id, campaignId: refs.campaignId, expectedPublicationRevision: 1, idempotencyKey: 'b17_withdraw_' + refs.publicationId.replaceAll('-', '') });
  await send('public_withdrawn', 'anonymous', '/public/plugins/ai-itrade/campaigns/' + refs.slug, 404);
  const withdrawn = await read('admin_withdrawn', '/campaigns/' + refs.campaignId + qs);
  assert.equal(withdrawn.campaign.publication.historicalState, 'withdrawn'); assert.equal(withdrawn.campaign.publication.currentValidity, 'invalid');
  for (const [kind, id] of [['campaigns', refs.campaignId], ['leads', refs.leadId]]) {
    const audit = await read('audit_' + kind, '/' + kind + '/' + id + '/audit' + qs);
    assert.ok(audit.total > 0); assert.ok(audit.items.every(x => !JSON.stringify(x).includes('@example.test')));
  }
  const cids = h.calls.filter(x => /^(campaign_list|campaign_detail|lead_list|lead_detail)$/.test(x.name)).map(x => x.correlationId);
  assert.ok((await h.sql("SELECT id FROM audit_log WHERE module='ai-itrade-admin' AND request_summary->>'correlationId'=ANY($1::text[])", [cids])).rowCount >= 4);
  pass('original-withdrawal-current-validity-and-exact-original-audit-associations');
  writeFileSync(resolve(h.binding.repository, '.artifacts/itrade-test/B17-admin-http.json'), JSON.stringify({ status: 'PASS', checks, refs, requests: h.calls, counts: { campaigns: count, filteredLeads: leads.total } }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.calls.length, refs, modelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.binding.repository, '.artifacts/itrade-test/B17-admin-http-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, refs, requests: h.calls }, null, 2));
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
} finally { if (temporary) await h.sql('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [temporary.id, temporary.role_id, temporary.permission_id]); }
