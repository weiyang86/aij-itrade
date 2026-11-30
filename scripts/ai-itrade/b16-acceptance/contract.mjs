import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { adminRequest, page as checkPage, immutable, iso } from './assertions.mjs';
import { loadSources } from './source-loader.mjs';

const time = '2026-11-30T23:00:00.000Z', enterpriseId = 'enterprise-b16-synthetic';
const memberId = 'reviewer-b16', reason = '合成契约：核对准确保存版本。';
const wire = value => JSON.parse(JSON.stringify(value));

/** Calls production projectors/serializers only; synthetic raw rows do NOT prove owner authorization. */
export function producers(s) {
  const template = { heading: 'B16 合成活动 <script>', body: '准确保存的营销结果。\n无模型执行。', ctaText: '合成联系' };
  const content = '准确保存的知识 v1；<script>untrusted</script>\n不替换成私有 v2。';
  const digest = createHash('sha256').update(content).digest('hex');
  const source = { documentId: 'cdocumentb160000000000001', documentCode: 'b16-synthetic', title: '合成知识 v1',
    sourceRevision: 1, sourceDigest: digest, authorMemberId: 'author-b16', savedAt: time, content };
  return {
    admin(state = 'pending', suffix = '1') {
      return s.adminProjector.requestItem({ id: 'request-b16-' + suffix, enterpriseId, workspaceId: 'workspace-b16',
        schemaVersion: 1, applicantSysUserId: 'requester-b16', applicantName: '合成申请人', targetSysUserId: 'target-b16', targetName: '合成目标',
        reason, state, revision: state === 'pending' ? 1 : 2, createdAt: new Date(time), expiresAt: new Date(Date.parse(time) + 900000),
        reviewerSysUserId: state === 'pending' ? null : 'reviewer-b16', reviewerName: '合成审核人',
        decision: state === 'pending' ? null : state === 'approved' ? 'approve' : 'return', decisionReason: reason,
        decidedAt: state === 'pending' ? null : new Date(time),
        applicantSessionId: 'PRIVATE_SENTINEL', applicantAuthorityFingerprint: 'PRIVATE_SENTINEL', targetFingerprint: 'PRIVATE_SENTINEL',
        requestKey: 'PRIVATE_SENTINEL', grantId: 'PRIVATE_SENTINEL', grantFingerprint: 'PRIVATE_SENTINEL' });
    },
    marketing(status = 'pending', suffix = '1') {
      return new s.campaign.CampaignReviewService(null).output({ id: 'review-b16-' + suffix, enterprise_id: enterpriseId,
        campaign_id: 'campaign-b16-' + suffix, campaign_revision: 1, source_record_id: 'task-b16', generation_id: 'generation-b16',
        source_task_revision: 2, result_revision: 3, template_hash: s.campaign.campaignTemplateHash(template), template,
        synthetic: true, created_by_member_id: 'creator-b16', submitted_by_member_id: 'applicant-b16', submitted_at: new Date(time), current: true,
        decision: status === 'pending' ? null : { decision: status, reason, reviewer_member_id: memberId, decided_at: new Date(time) } });
    },
    async knowledge(status = 'pending', suffix = 1, detail = true) {
      const row = { id: `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`, enterpriseId,
        documentId: source.documentId, sourceRevision: 1, sourceDigest: digest, purpose: '合成企业内部复核', scope: 'enterprise',
        authorMemberId: source.authorMemberId, applicantMemberId: 'applicant-b16', status, revision: status === 'pending' ? 1 : 2,
        createdAt: time, decision: status === 'pending' ? null : { decision: status === 'approved' ? 'approve' : 'return', reason, reviewerMemberId: memberId, decidedAt: time } };
      return new s.knowledge.KnowledgeSharingService(null, null, { publicationForRequest: async () => null }).output({}, row, source, detail);
    },
  };
}

export async function runContractChecks(roots = {}) {
  const s = loadSources(roots), p = producers(s), checks = [], calls = [];
  const originalFetch = globalThis.fetch;
  let dispatch;
  globalThis.fetch = async (url, init) => {
    const request = { url: new URL(url), init }; calls.push(request);
    assert.equal(init.credentials, 'include'); assert.equal(init.cache, 'no-store');
    assert.equal(request.url.origin, 'https://b16.invalid');
    return dispatch(request);
  };
  const success = value => new Response(JSON.stringify(s.envelope.createSuccessEnvelope(value)), { status: 200, headers: { 'content-type': 'application/json' } });
  const sdk = s.sdk.createClientApi(() => 'https://b16.invalid/api');
  const api = () => { const fence = new s.Fence(); fence.activate(); return s.consumerApi.createBusinessReviewApi(sdk, fence); };
  const signal = new AbortController().signal;
  const pass = name => checks.push({ name, status: 'PASS', evidence: 'SIMULATED_TRANSPORT_ACTUAL_PRODUCER_SDK_CONSUMER' });
  try {
    for (const state of ['pending', 'approved', 'returned']) {
      const value = p.admin(state); dispatch = () => success(value);
      assert.deepEqual(adminRequest(await sdk('/admin/plugins/ai-itrade/admin-access-review/requests/' + value.id)), wire(value));
      assert.ok(!JSON.stringify(value).includes('PRIVATE_SENTINEL'));
      for (const field of ['createdAt', 'expiresAt']) iso(value[field]);
      assert.equal(Date.parse(value.expiresAt) - Date.parse(value.createdAt), 900000);
      if (value.decision) iso(value.decision.decidedAt);
      for (const kind of ['marketing', 'knowledge']) {
        const detail = await p[kind](state), listItem = kind === 'knowledge' ? await p.knowledge(state, 1, false) : detail;
        dispatch = ({ url }) => success(url.pathname.endsWith('/' + detail.id) ? detail : { items: [listItem], total: 1, page: 1, pageSize: 20 });
        const client = api(), collection = await s.consumer.collection(client, kind, enterpriseId, 1, signal);
        const read = await s.consumer.read(client, collection.items[0], enterpriseId, signal);
        assert.deepEqual(read.value, wire(detail)); assert.equal(read.value.status, state);
        if (kind === 'knowledge') { assert.equal(Object.hasOwn(collection.items[0].value.source, 'content'), false); assert.equal(read.value.publication, null); }
        else assert.equal(read.value.templateHash, s.campaign.campaignTemplateHash(read.value.template));
      }
    }
    pass('all-three-states-detail-and-list-use-production-serializer-json-envelope-sdk-consumer');

    for (const kind of ['admin', 'marketing', 'knowledge']) for (const [number, count, total] of [[1, 20, 21], [2, 1, 21], [2, 0, 1], [1, 0, 0]]) {
      const items = await Promise.all(Array.from({ length: count }, (_, i) => kind === 'knowledge'
        ? p.knowledge('pending', i + 1, false) : p[kind]('pending', String(i + 1))));
      const value = kind === 'admin' ? s.adminDto.page(items, total, { page: number, pageSize: 20 }, v => v)
        : { items, total, page: number, pageSize: 20 };
      dispatch = () => success(value);
      const got = kind === 'admin' ? checkPage(await sdk('/admin/plugins/ai-itrade/admin-access-review/requests'), number, adminRequest)
        : await s.consumer.collection(api(), kind, enterpriseId, number, signal);
      assert.equal(got.items.length, count); assert.equal(got.total, total); assert.equal(got.page, number);
    }
    pass('nonempty-first-page-nonempty-page2-empty-page2-and-empty-total-remain-paged-objects');

    for (const kind of ['marketing', 'knowledge']) for (const choice of ['approved', 'returned']) {
      let saved = await p[kind](); const writes = [], reads = [];
      dispatch = async ({ url, init }) => {
        assert.ok(url.pathname.startsWith('/api/client/plugins/ai-itrade/'));
        if (init.method === 'POST') {
          const b = JSON.parse(init.body); writes.push(b);
          if (kind === 'marketing') s.campaignDto.campaignReviewInput(s.campaignDto.DecideCampaignReviewDto, b);
          else s.knowledgeDto.sharingInput(s.knowledgeDto.DecideSharingDto, b);
          assert.equal(b.decision, kind === 'marketing' ? choice : choice === 'approved' ? 'approve' : 'return');
          saved = await p[kind](choice); return success(saved);
        }
        reads.push(url.pathname);
        return success(url.pathname.endsWith('/' + saved.id) ? saved : { items: [kind === 'knowledge' ? await p.knowledge() : saved], total: 1, page: 1, pageSize: 20 });
      };
      const c = s.controller.createBusinessReviewController({ api: api(), enterpriseId,
        identity: { projectId: 'project-b16', memberId, sessionKey: 'synthetic-session-b16' },
        capabilities: { marketing: { read: true, operate: true, review: true }, knowledge: { read: true, operate: true, review: true } },
        requestKey: () => 'b16-stable-decision-key' });
      await c.start(); if (kind === 'knowledge') await c.selectKind(kind);
      const before = wire(saved); await c.open({ kind, value: wire(saved) }); c.editReason(reason); c.chooseDecision(choice); await c.decide();
      const state = c.getSnapshot(); assert.equal(writes.length, 1); assert.equal(state.detail.value.status, choice);
      immutable(kind, before, state.detail.value); assert.match(state.notice, /已保存并重读同一/);
      assert.ok(reads.at(-1).endsWith('/' + saved.id));
      assert.deepEqual(Object.keys(writes[0]).sort(), (kind === 'marketing'
        ? ['enterpriseId', 'campaignId', 'expectedRevision', 'expectedDecisionRevision', 'decision', 'reason', 'idempotencyKey']
        : ['enterpriseId', 'expectedRevision', 'decision', 'reason']).sort());
      c.dispose();
    }
    pass('actual-controller-posts-both-decision-bodies-to-original-dto-and-confirms-original-detail-reread');

    const create = { enterpriseId, targetSysUserId: 'target-b16', reason, idempotencyKey: 'b16-create-key' };
    const decide = { expectedRevision: 1, idempotencyKey: 'b16-decide-key', decision: 'approve', reason };
    assert.deepEqual(s.adminDto.createRequest(wire(create)), create); assert.deepEqual(s.adminDto.decisionRequest(wire(decide)), decide);
    for (const key of ['actor', 'projectId', 'namespace', 'mode']) assert.throws(() => s.adminDto.createRequest({ ...create, [key]: 'forged' }));
    assert.throws(() => s.adminDto.decisionRequest({ ...decide, decision: 'approved' }));
    assert.throws(() => s.knowledgeDto.sharingInput(s.knowledgeDto.DecideSharingDto,
      { enterpriseId, expectedRevision: 1, decision: 'approve', reason, idempotencyKey: 'forged' }));
    pass('admin-and-client-exact-original-dto-authority-and-state-vocabularies');

    for (const malformed of [[], { items: [], total: 0, page: 1, pageSize: 20 }, { success: false, data: null, message: 'denied' }]) {
      dispatch = () => new Response(JSON.stringify(malformed), { status: 200 });
      await assert.rejects(sdk('/client/plugins/ai-itrade/campaign-reviews'), e => e.status === 503);
    }
    for (const kind of ['marketing', 'knowledge']) {
      dispatch = () => success([]); await assert.rejects(s.consumer.collection(api(), kind, enterpriseId, 1, signal));
      dispatch = () => success(s.envelope.createSuccessEnvelope({ items: [], total: 0, page: 1, pageSize: 20 }));
      await assert.rejects(s.consumer.collection(api(), kind, enterpriseId, 1, signal));
      const original = await p[kind]();
      for (const patch of [{ status: 'approve' }, kind === 'marketing' ? { submittedAt: 'not-a-date' } : { createdAt: 'not-a-date' }]) {
        dispatch = () => success({ ...original, ...patch });
        await assert.rejects(s.consumer.read(api(), { kind, value: original }, enterpriseId, signal));
      }
    }
    pass('bare-arrays-bare-pages-double-envelopes-invalid-dates-and-state-mismatches-rejected');

    for (const status of [400, 401, 403, 404, 409, 410, 429, 503]) {
      dispatch = () => new Response('PRIVATE_ERROR_SENTINEL', { status, headers: { 'x-aij-error-code': 'B16_SAFE_CODE' } });
      await assert.rejects(sdk('/client/plugins/ai-itrade/campaign-reviews'), e => e.status === status && e.code === 'B16_SAFE_CODE' && !e.message.includes('PRIVATE_ERROR_SENTINEL'));
      const f = s.consumer.failure({ status }); assert.equal(f.code, status); assert.equal(f.denied, [401, 403].includes(status));
    }
    pass('original-sdk-safe-errors-and-consumer-denial-versus-conflict-classification');
    return { status: 'PASS', simulated: true, transport: 'IN_PROCESS_FETCH_STUB', checks, requests: calls.length,
      liveHttp: 'NOT_RUN', database: 'NOT_RUN', nativeUi: 'NOT_RUN', adminUiConsumer: 'NOT_RUN', modelCalls: 0 };
  } finally { globalThis.fetch = originalFetch; }
}

export function parseRoots(argv) {
  const roots = {}, flags = { '--source-root': 'sourceRoot', '--admin-source-root': 'adminSourceRoot', '--business-source-root': 'businessSourceRoot' };
  for (let i = 0; i < argv.length; i += 2) {
    assert.ok(flags[argv[i]] && argv[i + 1] && !argv[i + 1].startsWith('--'), 'B16_CONTRACT_USAGE');
    assert.equal(roots[flags[argv[i]]], undefined); roots[flags[argv[i]]] = resolve(argv[i + 1]);
  }
  return roots;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { console.log(JSON.stringify(await runContractChecks(parseRoots(process.argv.slice(2))), null, 2)); }
  catch (error) { console.error(JSON.stringify({ status: 'FAIL', simulated: true, reason: error.message })); process.exitCode = 1; }
}
