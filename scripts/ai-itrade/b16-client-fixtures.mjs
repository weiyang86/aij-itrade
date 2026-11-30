// Fresh original-owner applications for B16 acceptance, never fake decisions/model state.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createB16RootHttp } from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB16RootHttp(), a = h.fixture.enterprises.a, base = '/client/plugins/ai-itrade';
const marker = 'b16_' + randomUUID().replaceAll('-', '').slice(0, 15), refs = { marketing: {}, knowledge: {} };
let stage = 'ready';
async function send(name, actor, path, body) {
  const r = await h.http({ name, actor, path, method: 'POST', body }); assert.equal(r.status, 201, name + ': original HTTP refused'); return r.envelope.data;
}
try {
  assert.equal((await h.http({ name: 'ready', actor: 'anonymous', path: '/ready' })).status, 200);
  const source = (await h.sql(`SELECT g.id AS "generationId",g.record_id AS "taskId",g.result_revision AS "resultRevision"
    FROM ai_itrade_marketing_generation g JOIN ai_itrade_marketing_task t ON t.record_id=g.record_id AND t.revision=g.source_revision
    JOIN ai_itrade_scoped_record r ON r.id=g.record_id AND r.project_id=g.project_id AND r.enterprise_id=g.enterprise_id
    WHERE g.project_id=$1 AND g.enterprise_id=$2 AND g.workspace_id=$3 AND g.status='succeeded' AND g.result_revision>0
      AND r.status='active' AND r.synthetic=true ORDER BY g.created_at DESC LIMIT 1`, [h.binding.projectId, a.id, a.workspaceId])).rows[0];
  assert.ok(source, 'Reuse a current, saved real model result; do not generate content for test setup');
  for (const label of ['approve', 'return', 'native', 'stale']) {
    stage = 'marketing-' + label;
    const c = (await send('create_campaign_' + label, 'clients.applicant', base + '/campaigns', {
      enterpriseId: a.id, ...source, idempotencyKey: marker + '_campaign_' + label,
      template: { heading: 'B16 合成审核中心 ' + label, body: '纯合成活动用于验证原申请、准确版本和独立审核，不涉及客户外发。', ctaText: '合成咨询' },
    })).campaign;
    const r = await send('submit_campaign_' + label, 'clients.applicant', base + '/campaign-reviews', {
      enterpriseId: a.id, campaignId: c.id, expectedRevision: c.revision, idempotencyKey: marker + '_review_' + label,
    });
    assert.equal(r.status, 'pending'); assert.equal(r.submittedByMemberId, h.fixture.clients.applicant.id);
    refs.marketing[label] = { id: r.id, campaignId: c.id, revision: c.revision };
    stage = 'knowledge-' + label;
    const doc = await send('create_knowledge_' + label, 'clients.author', base + '/enterprise-knowledge/documents', {
      enterpriseId: a.id, documentCode: marker + '.' + label, title: 'B16 合成知识审核中心 ' + label,
      content: 'B16 纯合成资料。用途为软件验收；出口资料需核对产品、目的市场、负责人和日期，缺少依据须待核实。不是法规或行情。编号 ' + marker,
    });
    const k = await send('submit_knowledge_' + label, 'clients.author', base + '/knowledge-sharing/requests', {
      enterpriseId: a.id, documentId: doc.id, sourceRevision: 1, purpose: '本企业软件验收：由另一原授权审核身份核对准确保存版本。',
      idempotencyKey: marker + '_knowledge_' + label,
    });
    assert.equal(k.status, 'pending'); assert.equal(k.authorMemberId, h.fixture.clients.author.id);
    refs.knowledge[label] = { id: k.id, documentId: doc.id, updatedAt: doc.updatedAt };
  }
  h.persist('B16-client-refs.json', { ...refs, marker, requests: h.calls, newModelRequests: 0 });
  console.log(JSON.stringify({ status: 'PASS', marker, applications: 8, requests: h.calls.length, newModelRequests: 0 }));
} catch (error) {
  h.persist('B16-client-fixtures-failure.json', { stage, status: 'FAIL', requests: h.calls });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code || error.message?.split('\n')[0] })); process.exitCode = 1;
}
