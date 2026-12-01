// Root-only. Reuses the three B17 paid Runs; every content read/export uses original HTTP owners.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const references = JSON.parse(readFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-recognition-http.json'), 'utf8')).slots;
const base = '/client/ai-itrade/trade-pdf-evidence', original = '/client/plugins/ai-itrade/trade-documents';
const sha = value => createHash('sha256').update(value).digest('hex');
const canonical = value => value === null || typeof value !== 'object' ? JSON.stringify(value)
  : Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
    : '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
const checks = [], bundles = [], cleanups = []; let stage = 'ready';
const pass = name => checks.push({ name, status: 'PASS', evidence: 'LIVE_HTTP' });
const query = (ref, extra = {}) => '?' + new URLSearchParams({ enterpriseId: a.id, recordId: ref.recordId, ...extra });
const url = (ref, download = false, extra) => base + '/' + ref.reportId + (download ? '/download' : '') + query(ref, extra);
async function verify(ref, name) {
  const q = '?enterpriseId=' + a.id;
  const before = await h.client(0, name + '_original_before', original + '/' + ref.recordId + '/reports/' + ref.reportId + '/export' + q, 200, { bytes: true });
  const manifest = (await h.client(0, name + '_manifest', url(ref), 200)).data;
  assert.equal(manifest.report.originalBytesSha256, sha(before.buffer));
  for (const denied of ['text', 'fields', 'suggestion', 'review', 'manual', 'quote']) assert.ok(!(denied in manifest));
  const file = await h.client(0, name + '_download', url(ref, true), 200, { bytes: true });
  assert.equal(file.response.headers.get('content-type'), 'application/json');
  assert.equal(file.response.headers.get('content-disposition'), 'attachment; filename="evidence-' + ref.reportId + '.json"');
  assert.equal(Number(file.response.headers.get('content-length')), file.buffer.length);
  const bundle = JSON.parse(file.buffer.toString('utf8')), { evidenceDigest, ...payload } = bundle;
  assert.equal(evidenceDigest.value, sha(canonical(payload))); assert.equal(evidenceDigest.value, manifest.evidenceDigest.value);
  assert.equal(file.buffer.toString('utf8'), canonical(bundle) + '\n');
  assert.equal(bundle.source.pdfImportId, ref.pdfImportId); assert.equal(bundle.recognition.runId, ref.runId);
  assert.equal(bundle.recognition.traceId, ref.traceId); assert.equal(bundle.source.revision, 1);
  assert.equal(bundle.manual.recognitionReviewedVersion.revision, 2);
  for (const field of bundle.recognition.fields) {
    assert.equal(bundle.source.text.slice(field.start, field.end), field.quote);
    assert.deepEqual(field.actualPages, bundle.source.pages.filter(p => p.start < field.end && p.end > field.start).map(p => p.page));
  }
  const after = await h.client(0, name + '_original_after', original + '/' + ref.recordId + '/reports/' + ref.reportId + '/export' + q, 200, { bytes: true });
  assert.deepEqual(before.buffer, after.buffer);
  bundles.push({ kind: name, reportId: ref.reportId, pdfImportId: ref.pdfImportId, recordId: ref.recordId,
    runId: ref.runId, traceId: ref.traceId, sourceRevision: bundle.source.revision, manualRevision: bundle.manual.selectedVersion.revision,
    digest: evidenceDigest.value, originalReportHash: sha(before.buffer), originalReportBytesUnchanged: true });
  return bundle;
}
async function fault(name, condition, mutation, operation) {
  const fn = 'b18_evidence_' + randomUUID().replaceAll('-', '');
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $b18$ BEGIN IF ${condition} THEN ${mutation} END IF; RETURN NEW; END; $b18$`);
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`);
  const undo = async () => { await h.sql(`DROP TRIGGER IF EXISTS ${fn} ON public.audit_log`); await h.sql(`DROP FUNCTION IF EXISTS public.${fn}()`); };
  cleanups.push(undo); await operation(); await undo(); cleanups.pop(); pass(name);
}
try {
  await h.anonymous('ready', '/ready', 200); for (const actor of [0, 1, 2]) await h.login(actor);
  stage = 'existing-three-pdf-evidence';
  for (const ref of references) await verify(ref, ref.kind);
  pass('three-original-pdfs-reports-runs-traces-utf16-pages-canonical-hashes-and-unchanged-historical-bytes');
  stage = 'selected-manual-version';
  const first = references[0], q = '?enterpriseId=' + a.id;
  const existing = (await h.sql(`SELECT p.id,p.source_revision FROM ai_itrade_trade_document_report p
    JOIN ai_itrade_trade_document_version v ON v.record_id=p.record_id AND v.revision=p.source_revision
    WHERE p.record_id=$1 AND p.format_version=2 AND v.draft->'fields' @> $2::jsonb ORDER BY p.source_revision DESC LIMIT 1`,
  [first.recordId, JSON.stringify([{ id: 'b18-review-note', value: 'Synthetic review, no new model call' }])])).rows[0];
  let saved = existing ? { revision: existing.source_revision } : null, report = existing ? { id: existing.id } : null;
  if (!existing) {
    const document = (await h.client(0, 'manual_current', original + '/' + first.recordId + q, 200)).data;
    saved = (await h.client(0, 'manual_append', original + '/' + first.recordId, 200, { method: 'PATCH', body: {
      enterpriseId: a.id, expectedRevision: document.revision, draft: { ...document.draft,
        fields: [...document.draft.fields.filter(f => f.id !== 'b18-review-note'), { id: 'b18-review-note', label: 'B18 人工核对', value: 'Synthetic review, no new model call', provenance: 'manual' }] }, step: document.step,
    } })).data;
    report = (await h.client(0, 'manual_report', original + '/' + first.recordId + '/reports', 201, { method: 'POST', body: {
      enterpriseId: a.id, sourceRevision: saved.revision,
    } })).data;
  }
  const updated = await verify({ ...first, reportId: report.id }, 'manual_saved');
  assert.equal(updated.manual.selectedVersion.revision, saved.revision); assert.ok(saved.revision >= 3);
  assert.equal(updated.recognition.appliesToSelectedRevision, false); pass('pdf-one-recognition-review-two-later-selected-manual-version');
  stage = 'denials';
  await h.anonymous('evidence_anonymous', url(first, true), 401);
  // Original PDF owner conceals another member's import as 404; no uploader impersonation.
  await h.client(1, 'other_member_file_or_record', url(first, true), 404);
  await h.client(1, 'cross_enterprise', url(first, true, { enterpriseId: b.id }), 403);
  await h.client(0, 'wrong_record', url(first, true, { recordId: references[1].recordId }), 404);
  await h.client(0, 'wrong_pdf', url(first, true, { pdfImportId: references[1].pdfImportId }), 404);
  await h.client(0, 'forged_body_selector', url(first, false, { checksum: '0'.repeat(64) }), 400);
  const unsupported = (await h.sql(`SELECT p.id,p.record_id FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id=p.record_id
    WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.owner_member_id=$3 AND r.status='active' AND p.format_version=1 LIMIT 1`, [h.projectId, a.id, h.actor(0).id])).rows[0];
  assert.ok(unsupported);
  const refuse = await h.client(0, 'unsupported_v1', url({ ...first, recordId: unsupported.record_id, reportId: unsupported.id }), 409);
  assert.equal(refuse.response.headers.get('x-aij-error-code'), 'PDF_EVIDENCE_UNSUPPORTED_REPORT');
  pass('anonymous-cross-member-enterprise-mismatched-record-pdf-forged-input-and-unsupported-old-format');
  stage = 'export-revocation';
  const role = h.fixture.roles.find(r => r.workspaceId === a.workspaceId && r.code === 'ai-itrade-admin'); assert.ok(role);
  const initial = (await h.sql(`SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id
    WHERE g.role_id=$1 AND p.code='plugin.ai-itrade.enterprise.export'`, [role.id])).rows[0];
  assert.ok(initial); assert.equal(initial.deleted_at, null); const mark = new Date();
  assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND deleted_at IS NULL', [mark, initial.id])).rowCount, 1);
  const restore = async () => { assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND deleted_at=$3', [initial.deleted_at, initial.id, mark])).rowCount, 1); };
  cleanups.push(restore);
  await h.client(0, 'view_without_export', url(first), 200); await h.client(0, 'no_export', url(first, true), 403);
  await restore(); cleanups.pop(); pass('current-view-does-not-grant-export-original-permission-recheck');
  stage = 'audit-failure';
  const cid = h.invocation + '_audit_fail';
  await fault('original-audit-failure-emits-no-attachment-or-evidence',
    `NEW.module='ai-itrade-business' AND NEW.status='success' AND NEW.request_summary->>'correlationId'='${cid}'`,
    "RAISE EXCEPTION 'B18 synthetic audit failure';", () => h.client(0, 'audit_fail', url(first, true), 503));
  stage = 'file-after-read';
  const fileHash = sha(h.invocation + '_late_file'), fileId = updated.source.file.id;
  await fault('file-qualification-after-read-rejects-and-rolls-back-fault',
    `NEW.module='files' AND NEW.action='download' AND NEW.status='success' AND NEW.request_summary->>'correlationIdHash'='${fileHash}'`,
    `UPDATE file_asset SET status='missing' WHERE id='${fileId}' AND status='active';`, () => h.client(0, 'late_file', url(first, true), 403));
  assert.equal((await h.sql('SELECT status FROM file_asset WHERE id=$1', [fileId])).rows[0].status, 'active');
  stage = 'relogin'; await h.login(0, true);
  await verify(first, 'relogin'); pass('relogin-stable-evidence-from-original-saved-report');
  const cids = h.requests.filter(x => /_manifest$|_download$/.test(x.name)).map(x => x.correlationId);
  assert.equal((await h.sql("SELECT id FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=ANY($1::text[])", [cids])).rowCount, cids.length);
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B18-evidence-http.json'), JSON.stringify({ status: 'PASS', checks, bundles, requests: h.requests,
    newModelRequests: 0, temporaryStatesExactlyRestored: true, temporaryFaultsRemoved: true }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, newModelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B18-evidence-http-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, bundles, requests: h.requests }, null, 2));
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
} finally { for (const undo of cleanups.reverse()) await undo(); }
