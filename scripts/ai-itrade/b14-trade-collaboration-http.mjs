// Root-only original assignment/Gate/file owner acceptance. No model calls.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const root = '/client/plugins/ai-itrade/trade-documents', qs = '?enterpriseId=' + a.id, checks = [], cleanup = [];
let stage = 'ready', path, document, report, functionName, triggerName, sequence = 0;
const pass = name => checks.push({ name, status: 'PASS' });
const read = async () => (await h.client(0, 'collab_snapshot_' + (++sequence), path + qs, 200)).data;
const put = async (name, member, revision, expected = 200) => (await h.client(0, name, path + '/members/' + member, expected,
  { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: revision } })).data;
const remove = async (name, member, revision) => (await h.client(0, name, path + '/members/' + member, 200,
  { method: 'DELETE', body: { enterpriseId: a.id, expectedRevision: revision } })).data;
try {
  await h.anonymous('ready', '/ready', 200); for (const actor of [0, 1, 2, 4, 5]) await h.login(actor);
  document = (await h.client(0, 'collab_create_document', root, 201, { method: 'POST', body: { enterpriseId: a.id, sourceMode: 'text', step: 1,
    draft: { documentType: 'invoice', text: 'B14 synthetic invoice. Total USD 120. Manual review only.',
      fields: [{ id: 'total', label: '合成金额', value: '120', provenance: 'manual' }] } } })).data;
  path = root + '/' + document.id + '/collaboration';
  const original = await read();
  await h.anonymous('collab_anon', path + qs, 401);
  for (const actor of [1, 2, 4]) await h.client(actor, 'collab_no_assign_' + actor, path + qs, 403);
  await h.client(0, 'collab_forged_enterprise', path + '?enterpriseId=' + b.id, 403);
  const candidates = (await h.client(0, 'collab_candidates', path + '/members' + qs, 200)).data;
  assert.ok(candidates.members.some(m => m.memberId === h.actor(2).id));
  assert.ok(candidates.members.every(m => ![h.actor(0).id, h.actor(5).id].includes(m.memberId) && Object.keys(m).sort().join() === 'displayName,memberId'));
  await put('collab_cross_target', h.actor(5).id, original.revision, 403);
  await put('collab_self_target', h.actor(0).id, original.revision, 403);
  await h.client(2, 'collab_before_assignment', root + '/' + document.id + qs, 403);
  stage = 'assign-save-and-revoke';
  const assigned = await put('collab_assign_user', h.actor(2).id, original.revision); assert.equal(assigned.changed, true);
  const replay = await put('collab_assign_replay', h.actor(2).id, original.revision); assert.equal(replay.changed, false);
  await put('collab_stale_other_target', h.actor(1).id, original.revision, 409);
  const current = (await h.client(2, 'collab_user_reads_assigned', root + '/' + document.id + qs, 200)).data;
  document = (await h.client(2, 'collab_user_manual_review_save', root + '/' + document.id, 200, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedRevision: current.revision, step: 3, draft: { ...current.draft,
      fields: [{ id: 'total', label: '合成金额', value: '121', provenance: 'manual' }] } } })).data;
  assert.equal(document.revision, current.revision + 1);
  const versions = (await h.client(2, 'collab_user_versions', root + '/' + document.id + '/versions' + qs, 200)).data;
  assert.ok(versions.some(v => v.revision === document.revision));
  report = (await h.client(2, 'collab_user_report_create', root + '/' + document.id + '/reports', 201,
    { method: 'POST', body: { enterpriseId: a.id, sourceRevision: document.revision } })).data;
  await h.client(2, 'collab_user_report_read', root + '/' + document.id + '/reports/' + report.id + qs, 200);
  await h.client(2, 'collab_no_attached_export', root + '/' + document.id + '/reports/' + report.id + '/export' + qs, 403);
  await h.login(2, true);
  assert.equal((await h.client(2, 'collab_relogin_restores_manual_revision', root + '/' + document.id + qs, 200)).data.revision, document.revision);
  const removed = await remove('collab_revoke_user', h.actor(2).id, (await read()).revision); assert.equal(removed.changed, true);
  for (const [name, suffix] of [['read', ''], ['versions', '/versions'], ['reports', '/reports'], ['report_read', '/reports/' + report.id],
    ['report_export', '/reports/' + report.id + '/export'], ['recognition', '/recognitions'], ['analysis', '/analyses']]) {
    await h.client(2, 'collab_revoked_' + name, root + '/' + document.id + suffix + qs, [403, 404]);
  }
  await h.client(2, 'collab_revoked_save', root + '/' + document.id, 403, { method: 'PATCH', body: {
    enterpriseId: a.id, expectedRevision: document.revision, draft: document.draft, step: 3 } });
  pass('assignment_live_manual_revision_report_relogin_and_revoke_derived_scope');
  stage = 'same-transaction-audit-failure';
  functionName = 'b14_collab_' + randomUUID().replaceAll('-', ''); triggerName = functionName;
  const cid = h.invocation + '_collab_audit_failure';
  await h.sql(`CREATE FUNCTION public.${functionName}() RETURNS trigger LANGUAGE plpgsql AS $b14$ BEGIN
    IF NEW.module='ai-itrade-business' AND NEW.action='trade-document.collaboration-assign' AND NEW.status='success'
      AND NEW.request_summary->>'correlationId'='${cid}' THEN RAISE EXCEPTION 'B14 synthetic audit failure'; END IF; RETURN NEW; END; $b14$`);
  await h.sql(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${functionName}()`);
  await put('collab_audit_failure', h.actor(2).id, (await read()).revision, 503);
  assert.equal((await read()).assignees.some(m => m.memberId === h.actor(2).id), false);
  await h.sql(`DROP TRIGGER ${triggerName} ON public.audit_log`); triggerName = undefined;
  await h.sql(`DROP FUNCTION public.${functionName}()`); functionName = undefined; cleanup.push('exact-CID-owned-audit-trigger-removed');
  const beforeConcurrent = await read();
  const concurrent = await Promise.all([
    put('collab_concurrent_1', h.actor(2).id, beforeConcurrent.revision), put('collab_concurrent_2', h.actor(2).id, beforeConcurrent.revision),
  ]);
  assert.deepEqual(concurrent.map(v => v.changed).sort(), [false, true]);
  assert.equal((await h.sql('SELECT member_id FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [document.id, h.actor(2).id])).rowCount, 1);
  pass('original_unique_assignment_concurrency_cas_and_audit_rollback');
  stage = 'independent-original-file-scope';
  const form = new FormData(), bytes = Buffer.from('B14 synthetic personal file. File ownership is independent.');
  form.append('file', new Blob([bytes], { type: 'text/plain' }), 'b14-synthetic.txt');
  const file = (await h.client(0, 'collab_upload_original_personal_file', '/client/files', 201, { method: 'POST', body: form })).data;
  const fileDocument = (await h.client(0, 'collab_attach_original_file', root, 201, { method: 'POST', body: {
    enterpriseId: a.id, sourceMode: 'file', fileAssetId: file.id, step: 1, draft: { documentType: 'contract', text: '', fields: [] } } })).data;
  await h.client(1, 'collab_operator_can_read_business_record', root + '/' + fileDocument.id + qs, 200);
  await h.client(1, 'collab_operator_cannot_borrow_uploader_file', root + '/' + fileDocument.id + '/file' + qs, 403);
  const downloaded = await h.client(0, 'collab_original_file_owner_download', root + '/' + fileDocument.id + '/file' + qs, 200, { bytes: true });
  assert.deepEqual(downloaded.buffer, bytes);
  pass('business_visibility_never_grants_personal_FileAsset_bytes');
  const record = { status: 'PASS', checks, cleanup, requests: h.requests, enterpriseId: a.id, recordId: document.id,
    revision: document.revision, reportId: report.id, assigneeActor: 2, fileDocumentId: fileDocument.id, fileAssetId: file.id,
    inferenceRequests: 0, realHttp: true };
  h.persist('B14-trade-collaboration-reference.json', record);
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B14-trade-collaboration-http.json'), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', requests: h.requests.length, recordId: document.id }));
} catch (e) {
  h.persist('B14-trade-collaboration-failure.json', { status: 'FAIL', stage, requests: h.requests, recordId: document?.id, reportId: report?.id, cleanup });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: e.code ?? e.message?.split('\n')[0] })); process.exitCode = 1;
} finally {
  if (triggerName) await h.sql(`DROP TRIGGER ${triggerName} ON public.audit_log`);
  if (functionName) await h.sql(`DROP FUNCTION public.${functionName}()`);
}
