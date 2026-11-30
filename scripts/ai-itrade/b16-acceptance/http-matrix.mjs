import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { adminEnterprise, adminRequest, adminTarget, exact, immutable, page, responseContract } from './assertions.mjs';
import { ownerScenarios, policy } from './plan.mjs';

const access = '/admin/plugins/ai-itrade/admin-access-review';
const ledger = '/admin/plugins/ai-itrade/enterprise-ledger/enterprises/';
const campaign = '/client/plugins/ai-itrade/campaign-reviews';
const knowledge = '/client/plugins/ai-itrade/knowledge-sharing/requests';
const q = value => '?' + new URLSearchParams(value);
const key = () => 'b16_' + randomUUID().replaceAll('-', '');
const reason = 'B16 隔离合成验收：已核对准确保存版本。';
const blocked = code => Object.assign(new Error(code), { code, blocked: true });
function need(value, code) { if (!value) throw blocked(code); return value; }
const actor = (f, alias) => alias.split('.').reduce((v, k) => v?.[k], f);
const identityKeys = ['instanceId', 'repository', 'projectId', 'namespace'];

export function assertPublicFixture(fixture) {
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      assert.ok(!/password|secret|cookie|token|authorization|session/i.test(key), 'B16_PRIVATE_FIXTURE_FIELD'); visit(child);
    }
  }
  visit(fixture); identityKeys.forEach(k => assert.ok(typeof fixture?.[k] === 'string' && fixture[k], 'B16_FIXTURE_BINDING_' + k));
  for (const e of ['a', 'b']) {
    const row = need(fixture.enterprises?.[e], 'B16_ENTERPRISE_' + e + '_MISSING');
    assert.match(row.id, /^[A-Za-z0-9_-]{1,128}$/); assert.match(row.workspaceId, /^[A-Za-z0-9_-]{1,128}$/);
  }
  assert.notEqual(fixture.enterprises.a.id, fixture.enterprises.b.id);
}

/** Root supplies existing guarded original HTTP/auth, never a new auth implementation. */
export async function executeHttpMatrix(context) {
  need(context && typeof context.http === 'function' && typeof context.assertOwnership === 'function', 'B16_ROOT_ADAPTER_REQUIRED');
  assert.ok(['LIVE_HTTP', 'SIMULATED_HTTP'].includes(context.evidenceMode), 'B16_EVIDENCE_MODE_REQUIRED');
  const f = context.fixture; assertPublicFixture(f);
  const checks = [], requests = [], cleanup = [], seenCids = new Set();
  const coreIds = ['admin-core', 'client-marketing', 'client-knowledge'];
  const selectedCore = context.selectedCore ?? coreIds;
  assert.ok(Array.isArray(selectedCore) && selectedCore.length > 0 && new Set(selectedCore).size === selectedCore.length
    && selectedCore.every(id => coreIds.includes(id)), 'B16_INVALID_CORE_SELECTION');
  let stage = 'preflight', newGrantMayExist = false;
  async function guard() {
    const binding = await context.assertOwnership();
    identityKeys.forEach(k => assert.equal(binding?.[k], f[k], 'B16_TARGET_BINDING_' + k));
  }
  await guard();
  async function request(name, who, path, expected, { method = 'GET', body } = {}) {
    assert.match(name, /^[A-Za-z0-9_-]{1,90}$/); assert.ok(!requests.some(r => r.name === name), 'B16_REQUEST_NAME_REUSED');
    assert.ok(who === 'anonymous' || actor(f, who)?.id, 'B16_ACTOR_NOT_BOUND');
    assert.ok(path.startsWith('/admin/') || path.startsWith('/client/plugins/ai-itrade/'), 'B16_PATH_OUT_OF_SCOPE');
    assert.ok(!/(?:\/publish|\/withdraw|\/generate|\/execute|\/logout)(?:[/?]|$)/.test(path), 'B16_UNPLANNED_SIDE_EFFECT');
    await guard();
    const response = await context.http({ name, actor: who, method, path, ...(body === undefined ? {} : { body }) });
    const row = { name, actor: who, method, path: path.split('?')[0], expected, status: response?.status, pass: false };
    requests.push(row);
    if (response?.status === 429) throw blocked('B16_ORIGINAL_RATE_LIMIT_NO_RETRY');
    if (!(Array.isArray(expected) ? expected : [expected]).includes(response?.status)) {
      if (response?.status === 404) throw blocked('B16_ENDPOINT_OR_SCOPED_FIXTURE_UNAVAILABLE');
      if (response?.status === 503) throw blocked('B16_ORIGINAL_OWNER_UNAVAILABLE');
      if (response?.status === 401) throw blocked('B16_ORIGINAL_SESSION_UNAVAILABLE');
    }
    const data = responseContract(response, expected, seenCids, path.startsWith('/admin/workspaces/') ? 'original' : 'plugin');
    row.correlationId = response.correlationId; row.pass = true; return data;
  }
  async function group(id, run) {
    if (coreIds.includes(id) && !selectedCore.includes(id)) {
      checks.push({ id, status: 'NOT_RUN', reason: 'B16_EXPLICIT_CORE_SELECTION_OTHER_EVIDENCE_REQUIRED' }); return;
    }
    stage = id;
    try { await run(); checks.push({ id, status: 'PASS', evidence: context.evidenceMode }); }
    catch (error) { checks.push({ id, status: error.blocked ? 'BLOCKED' : 'FAIL', reason: error.blocked ? error.code : 'B16_ASSERTION_OR_OWNER_FAILURE',
      ...(requests.at(-1)?.pass === false ? { atRequest: requests.at(-1).name } : {}) }); }
  }
  async function originalGrant(label) {
    const ws = f.enterprises.a.workspaceId, target = need(f.admins?.target?.id, 'B16_ADMIN_TARGET_MISSING');
    for (let n = 1; n <= 3; n++) {
      const result = await request(label + '_' + n, 'admins.requester', `/admin/workspaces/${encodeURIComponent(ws)}/admin-grants` + q({ page: String(n), pageSize: '100' }), 200);
      exact(result, ['items', 'page', 'pageSize', 'total']); assert.equal(result.page, n); assert.equal(result.pageSize, 100);
      assert.ok(Number.isSafeInteger(result.total) && result.total >= 0 && Array.isArray(result.items) && result.items.length <= 100);
      const entry = result.items.find(v => v.user?.id === target);
      if (entry) {
        if (entry.grant !== null) {
          exact(entry.grant, ['mode', 'status', 'version']); assert.ok(['read', 'manage'].includes(entry.grant.mode));
          assert.ok(['active', 'revoked'].includes(entry.grant.status)); assert.match(entry.grant.version, /^[a-f0-9]{64}$/);
        }
        return entry.grant;
      }
      if (n * 100 >= result.total) break;
    }
    throw blocked('B16_TARGET_NOT_IN_BOUNDED_ORIGINAL_GRANT_DIRECTORY');
  }
  const grantPath = () => `/admin/workspaces/${encodeURIComponent(f.enterprises.a.workspaceId)}/admin-grants/${encodeURIComponent(f.admins.target.id)}`;
  const decisionPath = id => `${access}/requests/${encodeURIComponent(id)}/decision` + q({ enterpriseId: f.enterprises.a.id });
  async function revokeIfNeeded(label, final = false) {
    if (!newGrantMayExist) { cleanup.push({ name: 'new-admin-read', status: 'NOT_CREATED' }); return; }
    const grant = await originalGrant(label + '_read');
    if (grant?.status === 'active') {
      assert.equal(grant.mode, 'read');
      const revoked = await request(label + '_revoke', 'admins.requester', grantPath(), 200,
        { method: 'PATCH', body: { mode: null, expectedVersion: grant.version } });
      assert.equal(revoked.status, 'revoked'); assert.equal(revoked.mode, 'read');
      assert.match(revoked.version, /^[a-f0-9]{64}$/); assert.notEqual(revoked.version, grant.version);
      await request(label + '_ledger404', 'admins.target', ledger + encodeURIComponent(f.enterprises.a.id), 404);
    }
    if (final) newGrantMayExist = false;
    cleanup.push({ name: 'new-admin-read', status: grant === null ? 'NOT_CREATED' : 'REVOKED_ORIGINAL_CAS_HISTORY_RETAINED' });
  }
  try {
    await group('admin-core', async () => {
      const admins = ['requester', 'reviewer', 'target', 'outsider'].map(k => need(f.admins?.[k]?.id, 'B16_ADMIN_' + k.toUpperCase() + '_MISSING'));
      assert.equal(new Set(admins).size, 4);
      const enterpriseId = f.enterprises.a.id, query = q({ enterpriseId });
      await request('admin_before_ledger404', 'admins.target', ledger + encodeURIComponent(enterpriseId), 404);
      assert.equal(await originalGrant('admin_before_grant'), null, 'B16_TARGET_REQUIRES_NEVER_GRANTED_FIXTURE');
      const directory = page(await request('admin_enterprises', 'admins.requester', access + '/enterprises?page=1&pageSize=20', 200), 1, adminEnterprise);
      assert.ok(directory.items.some(v => v.enterpriseId === enterpriseId));
      const targets = page(await request('admin_targets', 'admins.requester', access + '/targets' + q({ enterpriseId, page: '1', pageSize: '20' }), 200), 1, adminTarget);
      assert.ok(targets.items.some(v => v.sysUserId === f.admins.target.id));
      for (const n of [1, 2]) page(await request('admin_requests_page' + n, 'admins.requester', access + '/requests' + q({ enterpriseId, page: String(n), pageSize: '20' }), 200), n, adminRequest);
      newGrantMayExist = true; // Even a forbidden write can unexpectedly succeed or have an unknown outcome.
      await request('admin_generic_expansion403', 'admins.requester', grantPath(), 403, { method: 'PATCH', body: { mode: 'read', expectedVersion: null } });
      for (const choice of ['return', 'approve']) {
        const created = adminRequest(await request('admin_create_' + choice, 'admins.requester', access + '/requests', 201,
          { method: 'POST', body: { enterpriseId, targetSysUserId: f.admins.target.id, reason, idempotencyKey: key() } }));
        assert.equal(created.state, 'pending'); assert.equal(created.applicant.sysUserId, f.admins.requester.id);
        assert.equal(created.target.sysUserId, f.admins.target.id); assert.equal(created.enterpriseId, enterpriseId);
        assert.equal(created.workspaceId, f.enterprises.a.workspaceId);
        assert.ok(Date.parse(created.expiresAt) - Date.parse(created.createdAt) <= 900000, 'B16_REQUEST_OUTLIVES_ORIGINAL_SESSION');
        const body = { expectedRevision: created.revision, idempotencyKey: key(), decision: choice, reason };
        await request('admin_self_' + choice, 'admins.requester', decisionPath(created.id), 403, { method: 'POST', body });
        await request('admin_target_' + choice, 'admins.target', decisionPath(created.id), 403, { method: 'POST', body });
        await request('admin_no_range_' + choice, 'admins.outsider', decisionPath(created.id), [403, 404], { method: 'POST', body });
        await request('admin_anon_' + choice, 'anonymous', decisionPath(created.id), 401, { method: 'POST', body });
        if (choice === 'approve') newGrantMayExist = true; // Unknown network/write outcome also requires exact cleanup.
        const decided = adminRequest(await request('admin_decide_' + choice, 'admins.reviewer', decisionPath(created.id), 201, { method: 'POST', body }));
        assert.equal(decided.state, choice === 'approve' ? 'approved' : 'returned'); assert.equal(decided.decision.reviewer.sysUserId, f.admins.reviewer.id);
        assert.equal(decided.decision.reason, reason); assert.equal(decided.id, created.id);
        for (const k of ['enterpriseId', 'workspaceId', 'applicant', 'target', 'reason', 'requestedMode', 'createdAt', 'expiresAt']) assert.deepEqual(decided[k], created[k]);
        assert.deepEqual(adminRequest(await request('admin_reread_' + choice, 'admins.requester', `${access}/requests/${encodeURIComponent(created.id)}` + query, 200)), decided);
        assert.deepEqual(await request('admin_replay_' + choice, 'admins.reviewer', decisionPath(created.id), 201, { method: 'POST', body }), decided);
        await request('admin_conflict_' + choice, 'admins.reviewer', decisionPath(created.id), 409, { method: 'POST', body: { ...body, idempotencyKey: key() } });
        if (choice === 'return') {
          assert.equal(await originalGrant('admin_after_return_grant'), null);
          await request('admin_after_return_ledger404', 'admins.target', ledger + encodeURIComponent(enterpriseId), 404);
        } else {
          const grant = need(await originalGrant('admin_approved_original_grant'), 'B16_APPROVAL_WITHOUT_ORIGINAL_GRANT');
          assert.equal(grant.mode, 'read'); assert.equal(grant.status, 'active');
          const read = await request('admin_target_ledger200', 'admins.target', ledger + encodeURIComponent(enterpriseId), 200);
          assert.equal(read.id, enterpriseId); assert.equal(read.workspaceId, f.enterprises.a.workspaceId); assert.equal(read.canExport, false);
          await request('admin_generic_manage403', 'admins.requester', grantPath(), 403, { method: 'PATCH', body: { mode: 'manage', expectedVersion: grant.version } });
          await revokeIfNeeded('admin_immediate');
          const revoked = await originalGrant('admin_revoked_original_grant'); assert.equal(revoked.status, 'revoked');
          await request('admin_old_decision409', 'admins.reviewer', decisionPath(created.id), 409, { method: 'POST', body });
          await request('admin_direct_restore403', 'admins.requester', grantPath(), 403, { method: 'PATCH', body: { mode: 'read', expectedVersion: revoked.version } });
          await request('admin_stale_revoke409', 'admins.requester', grantPath(), 409, { method: 'PATCH', body: { mode: null, expectedVersion: grant.version } });
          await request('admin_new_request_history409', 'admins.requester', access + '/requests', 409,
            { method: 'POST', body: { enterpriseId, targetSysUserId: f.admins.target.id, reason, idempotencyKey: key() } });
        }
      }
    });
    // Original auth/HTTP remains injected. Load the integrated C consumer only when a client group is requested.
    let consumer;
    for (const kind of ['marketing', 'knowledge']) await group('client-' + kind, async () => {
      for (const role of ['marketingReviewer', 'knowledgeReviewer', 'outsider']) need(f.clients?.[role]?.id, 'B16_CLIENT_' + role.toUpperCase() + '_MISSING');
      const reviewerActor = 'clients.' + kind + 'Reviewer', reviewer = actor(f, reviewerActor).id;
      assert.notEqual(f.clients.marketingReviewer.id, f.clients.knowledgeReviewer.id);
      if (!consumer) {
        try { consumer = (await import('./source-loader.mjs')).loadSources({ sourceRoot: context.sourceRoot }).consumer; }
        catch (error) {
          if (error.code === 'MODULE_NOT_FOUND' || error.message?.startsWith('B16_SOURCE_NOT_INTEGRATED')) throw blocked('B16_INTEGRATED_CONSUMER_SOURCE_UNAVAILABLE');
          throw error;
        }
      }
      const base = kind === 'marketing' ? campaign : knowledge, enterpriseId = f.enterprises.a.id;
      const pages = [];
      for (const n of [1, 2]) {
        const value = await request(kind + '_page' + n, reviewerActor, base + q({ enterpriseId, ...(kind === 'knowledge' ? { queue: 'review' } : {}), page: String(n), pageSize: '20' }), 200);
        const api = kind === 'marketing' ? { marketing: { list: async () => value } } : { knowledge: { requests: async () => value } };
        pages.push(await consumer.collection(api, kind, enterpriseId, n, new AbortController().signal));
      }
      assert.equal(pages[0].total, pages[1].total); assert.equal(new Set(pages.flatMap(p => p.items.map(v => v.value.id))).size, pages.reduce((n, p) => n + p.items.length, 0));
      for (const choice of ['approve', 'return']) {
        const ref = need(f[kind]?.[choice], 'B16_' + kind.toUpperCase() + '_' + choice.toUpperCase() + '_REF_MISSING');
        need(ref.id && (kind !== 'marketing' || ref.campaignId), 'B16_ORIGINAL_PENDING_REF_INVALID');
        const detailPath = ent => `${base}/${encodeURIComponent(ref.id)}` + q({ enterpriseId: ent, ...(kind === 'marketing' ? { campaignId: ref.campaignId } : {}) });
        const raw = await request(kind + '_detail_' + choice, reviewerActor, detailPath(enterpriseId), 200);
        const api = kind === 'marketing' ? { marketing: { detail: async () => raw } } : { knowledge: { read: async () => raw } };
        const before = (await consumer.read(api, { kind, value: { id: ref.id, campaignId: ref.campaignId } }, enterpriseId, new AbortController().signal)).value;
        assert.equal(before.status, 'pending');
        const applicantId = kind === 'marketing' ? before.submittedByMemberId : before.applicantMemberId;
        const applicantAlias = need(Object.entries(f.clients).find(([, v]) => v.id === applicantId)?.[0], 'B16_ORIGINAL_APPLICANT_ACTOR_NOT_BOUND');
        assert.notEqual(applicantId, reviewer);
        if (kind === 'marketing') assert.equal(applicantId, f.clients.knowledgeReviewer.id);
        assert.notEqual(kind === 'marketing' ? before.createdByMemberId : before.authorMemberId, reviewer);
        if (kind === 'knowledge') { assert.equal(before.authorMemberId, f.clients.marketingReviewer.id); assert.equal(before.publication, null); }
        const body = kind === 'marketing' ? { enterpriseId, campaignId: ref.campaignId, expectedRevision: before.campaignRevision,
          expectedDecisionRevision: before.decisionRevision, decision: choice === 'approve' ? 'approved' : 'returned', reason, idempotencyKey: key() }
          : { enterpriseId, expectedRevision: before.revision, decision: choice, reason };
        const path = `${base}/${encodeURIComponent(ref.id)}/decision`;
        await request(kind + '_self_' + choice, 'clients.' + applicantAlias, path, 403, { method: 'POST', body });
        if (kind === 'knowledge') await request(kind + '_author_' + choice, 'clients.marketingReviewer', path, 403, { method: 'POST', body });
        await request(kind + '_outsider_' + choice, 'clients.outsider', detailPath(enterpriseId), 403);
        await request(kind + '_cross_' + choice, reviewerActor, detailPath(f.enterprises.b.id), kind === 'marketing' ? 404 : 403);
        await request(kind + '_admin_token_' + choice, 'admins.target', detailPath(enterpriseId), 401);
        await request(kind + '_anon_' + choice, 'anonymous', detailPath(enterpriseId), 401);
        const decided = await request(kind + '_decide_' + choice, reviewerActor, path, 201, { method: 'POST', body });
        assert.equal(decided.id, before.id); assert.equal(decided.status, choice === 'approve' ? 'approved' : 'returned');
        assert.equal(decided.decision.reviewerMemberId, reviewer); assert.equal(decided.decision.reason, reason); immutable(kind, before, decided);
        const reread = await request(kind + '_reread_' + choice, reviewerActor, detailPath(enterpriseId), 200);
        const readApi = kind === 'marketing' ? { marketing: { detail: async () => reread } } : { knowledge: { read: async () => reread } };
        await consumer.read(readApi, { kind, value: before }, enterpriseId, new AbortController().signal);
        assert.deepEqual(reread, decided);
        assert.deepEqual(await request(kind + '_replay_' + choice, reviewerActor, path, 201, { method: 'POST', body }), decided);
        await request(kind + '_conflict_' + choice, reviewerActor, path, 409,
          { method: 'POST', body: { ...body, reason: reason + ' changed' } });
      }
    });
    for (const item of ownerScenarios) {
      const hook = context.hooks?.[item.id];
      if (!hook) { checks.push({ id: item.id, status: 'NOT_RUN', reason: 'B16_ROOT_OWNER_HOOK_REQUIRED' }); continue; }
      await group(item.id, async () => {
        await guard();
        const receipt = await hook({ request, fixture: f, policy });
        assert.equal(receipt?.status, 'PASS'); assert.equal(receipt.realOwner, true);
        assert.ok(Array.isArray(receipt.evidence) && receipt.evidence.length && receipt.evidence.every(v => typeof v === 'string' && /^[A-Za-z0-9_./:-]{1,240}$/.test(v)));
        assert.ok(['NOT_CREATED', 'RESTORED_EXACT_PRETEST', 'REMOVED_EXACT'].includes(receipt.cleanup));
        cleanup.push({ name: item.id, status: receipt.cleanup });
        checks.push({ id: item.id + '-receipt', status: 'PASS', evidence: receipt.evidence });
      });
    }
  } finally {
    stage = 'cleanup';
    try { await revokeIfNeeded('cleanup', true); }
    catch { cleanup.push({ name: 'new-admin-read', status: 'FAILED_ROOT_ACTION_REQUIRED' }); }
  }
  return { status: checks.some(v => v.status === 'FAIL') || cleanup.some(v => v.status === 'FAILED_ROOT_ACTION_REQUIRED') ? 'FAIL'
    : checks.some(v => ['BLOCKED', 'NOT_RUN'].includes(v.status)) ? 'INCOMPLETE' : 'HTTP_PASS', stage,
  evidenceMode: context.evidenceMode, policy, checks, requests, cleanup,
  nativeUi: 'NOT_RUN', formalAcceptance: 'ROOT_DECIDES', modelCalls: 'ROOT_ACCOUNTING_HOOK_REQUIRED' };
}
