// At most three original-owner real requests, durable keys before admission; no provider retry loop.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { validateSuggestion, manualReview } from '../verification/itrade/b8-trade-recognition/contract.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), source = JSON.parse(readFileSync(resolve(h.directory, 'B17-pdf-reference.json'), 'utf8'));
assert.equal(source.instanceId, h.owner.instanceId); assert.equal(source.projectId, h.projectId);
const reference = resolve(h.directory, 'B17-pdf-recognition-reference.json'), qs = '?enterpriseId=' + source.imports[0].item.enterpriseId;
const state = existsSync(reference) ? JSON.parse(readFileSync(reference, 'utf8')) : {
  slots: source.imports.map(x => ({ kind: x.kind, recordId: x.item.recordId, pdfImportId: x.item.id, key: 'b17_pdf_' + x.item.id.replaceAll('-', '') })),
};
assert.deepEqual(state.slots.map(x => x.recordId), source.imports.map(x => x.item.recordId));
const save = () => h.persist('B17-pdf-recognition-reference.json', state); save();
const checks = []; let stage = 'ready';
try {
  await h.anonymous('recognition_ready', '/ready', 200); await h.login(0);
  for (const [i, slot] of state.slots.entries()) {
    stage = slot.kind; const item = source.imports[i].item, base = '/client/plugins/ai-itrade/trade-documents/' + slot.recordId;
    let result;
    if (!slot.recognitionId) {
      const count = Number((await h.sql("SELECT count(*)::int n FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id WHERE b.project_id=$1 AND b.run_key='application:2026-11'", [h.projectId])).rows[0].n);
      assert.ok(count < 44 && count < 42, 'B17 total new call ceiling is 3 from 39; never clear or raise it');
      result = (await h.client(0, 'recognition_submit_' + i, base + '/recognitions', 201, { method: 'POST', body: {
        enterpriseId: item.enterpriseId, expectedRevision: 1, idempotencyKey: slot.key } })).data;
      slot.recognitionId = result.recognition.id; slot.runId = result.recognition.runId; save();
    } else result = (await h.client(0, 'recognition_existing_' + i, base + '/recognitions/' + slot.recognitionId + qs, 200)).data;
    // Reads existing Run only. Refresh binds its actual result without re-admitting a provider attempt.
    for (let n = 0; ['queued', 'running'].includes(result.recognition.status) && n < 20; n++) {
      await new Promise(done => setTimeout(done, 1500));
      result = (await h.client(0, 'recognition_refresh_' + i + '_' + n, base + '/recognitions/' + slot.recognitionId + '/refresh', 201,
        { method: 'POST', body: { enterpriseId: item.enterpriseId } })).data;
    }
    assert.equal(result.recognition.status, 'succeeded'); assert.equal(result.recognition.parseErrorCode, null);
    validateSuggestion(result.suggestion, { documentType: slot.kind, text: item.content }); assert.ok(result.traceId);
    slot.runId = result.recognition.runId; slot.traceId = result.traceId;
    slot.evidence = result.suggestion.fields.map(f => ({ id: f.id, quote: f.quote, start: f.start, end: f.end,
      pages: item.pages.filter(p => f.start >= p.start && f.end <= p.end).map(p => p.page) }));
    assert.ok(slot.evidence.every(f => f.pages.length === 1), 'Quotes map to actual extracted PDF pages'); save();
    if (!result.recognition.reviewedRevision) {
      const review = manualReview(result.suggestion); review.fields[0].value += ' [B17 human-checked synthetic]';
      result = (await h.client(0, 'manual_review_' + i, base + '/recognitions/' + slot.recognitionId + '/review', 201,
        { method: 'POST', body: { enterpriseId: item.enterpriseId, expectedRevision: 1, review } })).data;
      assert.equal(result.document.revision, 2); assert.equal(result.recognition.reviewedRevision, 2);
    }
    await h.client(0, 'review_repeat_conflict_' + i, base + '/recognitions/' + slot.recognitionId + '/review', 409,
      { method: 'POST', body: { enterpriseId: item.enterpriseId, expectedRevision: 1, review: result.review } });
    const report = (await h.client(0, 'report_create_' + i, base + '/reports', 201, { method: 'POST', body: { enterpriseId: item.enterpriseId, sourceRevision: 2 } })).data;
    slot.reportId = report.id; assert.equal(report.formatVersion, 2); save();
    const exported = await h.client(0, 'report_export_' + i, base + '/reports/' + report.id + '/export' + qs, 200, { bytes: true });
    const snapshot = JSON.parse(exported.buffer.toString('utf8')); assert.equal(snapshot.id, report.id);
    const oldSource = (await h.client(0, 'immutable_pdf_source_' + i, '/client/ai-itrade/trade-pdf-imports/' + item.id + '/source' + qs, 200)).data;
    assert.equal(oldSource.sourceRevision, 1); assert.equal(oldSource.content, item.content);
    const current = (await h.client(0, 'manual_current_' + i, base + qs, 200)).data; assert.equal(current.revision, 2); assert.ok(current.draft.fields[0].value.includes('human-checked'));
    const file = await h.client(0, 'original_pdf_download_' + i, base + '/file' + qs, 200, { bytes: true });
    assert.deepEqual(file.buffer, readFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-samples/' + slot.kind + '.pdf')));
    checks.push({ name: slot.kind, status: 'PASS', evidence: 'REAL_PROVIDER_AND_LIVE_HTTP', runId: slot.runId, traceId: slot.traceId, reportId: slot.reportId });
  }
  await h.login(0, true);
  for (const [i, slot] of state.slots.entries()) {
    const base = '/client/plugins/ai-itrade/trade-documents/' + slot.recordId;
    const result = (await h.client(0, 'relogin_recognition_' + i, base + '/recognitions/' + slot.recognitionId + qs, 200)).data;
    assert.equal(result.recognition.runId, slot.runId); assert.equal(result.recognition.reviewedRevision, 2);
    assert.equal((await h.client(0, 'relogin_report_' + i, base + '/reports/' + slot.reportId + qs, 200)).data.id, slot.reportId);
  }
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-recognition-http.json'), JSON.stringify({ status: 'PASS', checks, slots: state.slots, requests: h.requests }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, runs: state.slots.map(x => x.runId) }));
} catch (error) {
  save(); writeFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-recognition-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, requests: h.requests }, null, 2));
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
}
