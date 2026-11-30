// Root-only real success/denial matrix. No model calls, no public/network data.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const base = '/client/plugins/ai-itrade/knowledge-sharing', kb = '/client/plugins/ai-itrade/enterprise-knowledge/documents';
const marker = 'b13share' + randomUUID().replaceAll('-', '').slice(0, 12), query = marker + ' export';
const checks = [], cleanup = [], pass = name => checks.push({ name, status: 'PASS' });
const q = '?enterpriseId=' + a.id, post = (actor, name, path, body, expected = 201) => h.client(actor, name, path, expected, { method: 'POST', body: { enterpriseId: a.id, ...body } });
let stage = 'ready', trigger, fn;
try {
  await h.anonymous('ready', '/ready', 200);
  for (const actor of [0, 1, 2, 4]) await h.login(actor);
  await h.anonymous('sharing_anonymous', base + '/published' + q, 401);
  await h.client(4, 'sharing_cross_enterprise', base + '/published' + q, 403);
  await h.client(2, 'sharing_forged_enterprise', base + '/published?enterpriseId=' + randomUUID(), 403);
  stage = 'original-source-and-apply';
  const content = `纯合成本企业共享资料 ${marker} export。资料编号B13-SHARE，保存日期2026-11-30。先核对产品、目的市场、数量、资料负责人；缺少依据须标记待核实。仅用于软件验收，不是法规或行情。`;
  let document = (await h.client(0, 'sharing_create_source', kb, 201, { method: 'POST', body: { enterpriseId: a.id,
    documentCode: marker, title: 'B13 合成企业共享资料', content } })).data;
  const apply = async (name, revision, key = name) => (await post(0, name, base + '/requests', { documentId: document.id, sourceRevision: revision,
    purpose: '本企业合成出口资料协作，仅共享已批准版本', idempotencyKey: marker + key })).data;
  let request = await apply('sharing_apply', 1);
  const replay = await apply('sharing_apply_replay', 1, 'sharing_apply'); assert.equal(replay.id, request.id); assert.equal(replay.revision, 1);
  await post(2, 'sharing_no_review', base + '/requests/' + request.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '无权用户不得审核' }, 403);
  await post(4, 'sharing_cross_review', base + '/requests/' + request.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '跨企业不得审核' }, 403);
  const queue = (await h.client(1, 'sharing_review_queue', base + '/requests' + q + '&queue=review&pageSize=100', 200)).data;
  assert.ok(queue.items.some(r => r.id === request.id && r.sourceRevision === 1));
  const before = (await post(2, 'sharing_before_publish', base + '/query', { query })).data;
  assert.equal(before.result, 'REFUSED');
  request = (await post(1, 'sharing_approve', base + '/requests/' + request.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '独立成员核对准确V1和用途，批准' })).data;
  assert.equal(request.status, 'approved'); assert.equal(request.publication, null);
  assert.equal((await post(2, 'sharing_approved_not_published', base + '/query', { query })).data.result, 'REFUSED');
  request = (await post(0, 'sharing_publish', base + '/requests/' + request.id + '/publish', { expectedRevision: 2, idempotencyKey: marker + 'publish1' })).data;
  const publication1 = request.publication; assert.ok(publication1.current); assert.equal(request.revision, 3);
  const again = (await post(0, 'sharing_publish_replay', base + '/requests/' + request.id + '/publish', { expectedRevision: 2, idempotencyKey: marker + 'publish1' })).data;
  assert.equal(again.publication.id, publication1.id);
  const sourcePath = id => base + '/publications/' + id + '/source' + q + '&query=' + encodeURIComponent(query);
  const found = (await post(2, 'sharing_query_only_member', base + '/query', { query })).data;
  assert.equal(found.result, 'EVIDENCE_FOUND'); assert.equal(found.citations[0].documentId, document.id);
  let source = (await h.client(2, 'sharing_published_source', sourcePath(publication1.id), 200)).data;
  assert.equal(source.content, content); assert.equal(source.sourceRevision, 1);
  for (const l of source.locations) assert.equal(source.content.slice(l.start, l.end), l.text);
  await h.client(2, 'sharing_private_owner_bypass', kb + '/' + document.id + q, [403, 404]);
  pass('real_exact_version_independent_approval_separate_publication_query_and_source');
  stage = 'private-v2-and-failed-publish-keeps-v1';
  document = (await h.client(0, 'sharing_private_v2', kb + '/' + document.id, 200, { method: 'PATCH', body: { enterpriseId: a.id,
    expectedUpdatedAt: document.updatedAt, content: content + '\n私有第二版：未经审核不得公开。' } })).data;
  source = (await h.client(2, 'sharing_private_v2_preserves_v1', sourcePath(publication1.id), 200)).data;
  assert.equal(source.content, content); assert.equal(source.sourceRevision, 1);
  let next = await apply('sharing_apply_v2', 2);
  await post(0, 'sharing_unapproved_publish', base + '/requests/' + next.id + '/publish', { expectedRevision: 1, idempotencyKey: marker + 'unapproved' }, 409);
  next = (await post(1, 'sharing_approve_v2', base + '/requests/' + next.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '独立核对V2后批准' })).data;
  fn = 'b13_sharing_audit_' + randomUUID().replaceAll('-', ''); const cid = h.invocation + '_sharing_publish_audit_failure';
  assert.match(fn, /^b13_sharing_audit_[a-f0-9]{32}$/); assert.match(cid, /^[a-z0-9_]+$/);
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $b13$ BEGIN
    IF NEW.module='ai-itrade-business' AND NEW.action='enterprise-knowledge.sharing-publish' AND NEW.status='success'
      AND NEW.request_summary->>'correlationId'='${cid}' THEN RAISE EXCEPTION 'B13 synthetic audit rollback'; END IF; RETURN NEW; END; $b13$`);
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`); trigger = fn;
  await post(0, 'sharing_publish_audit_failure', base + '/requests/' + next.id + '/publish', { expectedRevision: 2, idempotencyKey: marker + 'publish2' }, 503);
  const unchanged = (await h.client(0, 'sharing_after_audit_failure', base + '/requests/' + next.id + q, 200)).data;
  assert.equal(unchanged.revision, 2); assert.equal(unchanged.publication, null);
  assert.equal((await h.client(2, 'sharing_failed_publish_keeps_v1', sourcePath(publication1.id), 200)).data.content, content);
  await h.sql(`DROP TRIGGER ${fn} ON public.audit_log`); trigger = undefined;
  await h.sql(`DROP FUNCTION public.${fn}()`); fn = undefined; cleanup.push('exact-CID-audit-trigger-removed');
  next = (await post(0, 'sharing_publish_v2', base + '/requests/' + next.id + '/publish', { expectedRevision: 2, idempotencyKey: marker + 'publish2' })).data;
  const publication2 = next.publication;
  await h.client(2, 'sharing_old_pointer_rejected', sourcePath(publication1.id), 404);
  assert.equal((await h.client(2, 'sharing_v2_exact_source', sourcePath(publication2.id), 200)).data.content, document.content);
  pass('private_v2_no_leak_audit_failure_atomic_rollback_and_exact_pointer_switch');
  stage = 'withdraw-and-republish-preview';
  await post(0, 'sharing_stale_withdraw', base + '/requests/' + next.id + '/withdraw', { expectedRevision: 2, idempotencyKey: marker + 'oldwithdraw', reason: '陈旧revision不得撤回' }, 409);
  next = (await post(0, 'sharing_withdraw', base + '/requests/' + next.id + '/withdraw', { expectedRevision: 3, idempotencyKey: marker + 'withdraw', reason: '合成测试撤回验证' })).data;
  assert.equal(next.publication.status, 'withdrawn');
  await h.client(2, 'sharing_withdrawn_source', sourcePath(publication2.id), 404);
  assert.equal((await post(2, 'sharing_withdrawn_query', base + '/query', { query })).data.result, 'REFUSED');
  const reviewerDoc = (await h.client(1, 'sharing_reviewer_own_document', kb, 201, { method: 'POST', body: { enterpriseId: a.id,
    documentCode: marker + '.reviewer', title: '合成自审拒绝资料', content: '纯合成独立复核验收 shared review，不向其他企业共享。' } })).data;
  const own = (await post(1, 'sharing_reviewer_own_apply', base + '/requests', { documentId: reviewerDoc.id, sourceRevision: 1, purpose: '验证有审核权限的作者也不能自审', idempotencyKey: marker + 'self' })).data;
  await post(1, 'sharing_actual_review_grant_self_denied', base + '/requests/' + own.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '同一身份自审必须拒绝' }, 403);
  let returned = await apply('sharing_return_apply', 2);
  returned = (await post(1, 'sharing_return_decision', base + '/requests/' + returned.id + '/decision', { expectedRevision: 1, decision: 'return', reason: '合成资料用途需补充' })).data;
  assert.equal(returned.status, 'returned');
  let preview = await apply('sharing_final_preview_apply', 2);
  preview = (await post(1, 'sharing_final_preview_approve', base + '/requests/' + preview.id + '/decision', { expectedRevision: 1, decision: 'approve', reason: '合成V2演示留存，独立核对通过' })).data;
  preview = (await post(0, 'sharing_final_preview_publish', base + '/requests/' + preview.id + '/publish', { expectedRevision: 2, idempotencyKey: marker + 'preview' })).data;
  await h.login(0, true);
  assert.equal((await h.client(0, 'sharing_relogin_reread', base + '/requests/' + preview.id + q, 200)).data.publication.id, preview.publication.id);
  pass('withdraw_invalidates_next_read_and_search_self_review_denied_return_and_relogin');
  const record = { status: 'PASS', stage: 'complete', enterpriseId: a.id, crossEnterpriseId: b.id, marker, query, documentId: document.id,
    requestId: preview.id, publicationId: preview.publication.id, checks, cleanup, requests: h.requests, inferenceRequests: 0, realHttp: true };
  h.persist('B13-sharing-reference.json', record);
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B13-sharing-http.json'), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, requestId: preview.id, publicationId: preview.publication.id, inferenceRequests: 0 }));
} catch (error) {
  h.persist('B13-sharing-http-failure.json', { status: 'FAIL', stage, requests: h.requests });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1;
} finally {
  if (trigger) await h.sql(`DROP TRIGGER ${trigger} ON public.audit_log`);
  if (fn) await h.sql(`DROP FUNCTION public.${fn}()`);
}
