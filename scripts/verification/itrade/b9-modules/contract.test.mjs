import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseArguments, validateReference, safeRow, required, resultStatus, windowFor, assertMetadata, assertSuggestion,
  assertReview, assertPage, assertMetric, recomputeMetric, visibleRecords, auditFaultPlan, assertAnalysis } from './main.mjs';

const directory = dirname(fileURLToPath(import.meta.url)), main = resolve(directory, 'main.mjs');
const owner = { instanceId: 'instance-test' }, projectId = 'project-test';
const reference = () => ({ instanceId: owner.instanceId, projectId, slots: ['contract', 'packing-list', 'invoice'].map((type, i) => ({
  type, recordId: 'record-' + i, enterpriseId: 'enterprise-a', sourceRevision: 1, member: [1, 2, 0][i],
  idempotencyKey: 'already_saved_key_' + i, analysisId: 'analysis-' + i, runId: 'run-' + i, traceId: 'trace-' + i, reviewRevision: 1, reportId: 'report-' + i })) });
const asOf = '2026-11-29T00:00:00.000Z', window = windowFor(7, asOf);
const scope = { projectId, enterpriseId: 'enterprise-a', workspaceId: 'workspace-a', memberId: 'member-user', role: 'user', synthetic: true };
const metadata = { ...window, enterpriseId: scope.enterpriseId, recordVisibility: 'own-or-assigned', synthetic: true };
const draft = { documentType: 'contract', text: '😀 ABA ABA', fields: [] };
const suggestion = { documentType: 'contract', summary: 'Saved suggestion', items: [{ id: 'item', kind: 'observation', title: 'Check', detail: 'Verify', quote: 'ABA', occurrence: 2, start: 7, end: 10 }] };
const review = { revision: 1, summary: 'Human', items: [{ id: 'item', kind: 'observation', title: 'Check', detail: 'Verified by human' }], confirmedBy: 'member-user', confirmedAt: asOf };

test('import is silent under filesystem permissions excluding every config/private/helper path', () => {
  const code = 'globalThis.fetch=()=>{throw Error("UNEXPECTED_NETWORK")};await import(' + JSON.stringify(new URL('./main.mjs', import.meta.url).href) + ');';
  const child = spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + directory, '--input-type=module', '-e', code],
    { cwd: '/', env: {}, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, '');
});
test('CLI requires execute and refuses paid/live/unknown/duplicate flags before helper import', () => {
  for (const args of [[], ['--enable-fixture-mutations'], ['--execute', '--paid-live'], ['--execute', '--execute'], ['--execute', '--model']]) {
    const child = spawnSync(process.execPath, [main, ...args], { cwd: '/', env: {}, encoding: 'utf8' });
    assert.equal(child.status, 2); assert.equal(child.stdout, '');
    assert.deepEqual(JSON.parse(child.stderr), { status: 'REJECTED', check: 'explicit-execute-required', newModelRequests: 0 });
  }
  assert.deepEqual(parseArguments(['--execute']), { fixtureMutations: false, auditFault: false });
  assert.deepEqual(parseArguments(['--execute', '--enable-fixture-mutations', '--enable-audit-fault']), { fixtureMutations: true, auditFault: true });
});
test('references require exact real bindings, source versions, owner and fixed three actors', () => {
  assert.equal(validateReference(reference(), owner, projectId).slots.length, 3);
  const withExport = reference(); withExport.slots.forEach((slot, i) => { slot.exportMember = [1, 0, 0][i]; });
  assert.equal(validateReference(withExport, owner, projectId).slots[1].exportMember, 0);
  const withAdmission = reference(); withAdmission.slots.forEach(slot => { slot.admissionRequested = true; });
  assert.equal(validateReference(withAdmission, owner, projectId).slots[0].admissionRequested, true);
  withAdmission.slots[0].admissionRequested = false; assert.throws(() => validateReference(withAdmission, owner, projectId));
  withExport.slots[1].exportMember = 2; assert.throws(() => validateReference(withExport, owner, projectId));
  for (const mutate of [r => { r.instanceId = 'foreign'; }, r => { r.projectId = 'foreign'; }, r => r.slots.pop(),
    r => { r.slots[1].member = 1; }, r => { r.slots[2].runId = r.slots[0].runId; }, r => { r.slots[0].idempotencyKey = ''; },
    r => { r.slots[0].sourceRevision = 0; }, r => { r.slots[0].body = 'sensitive'; }, r => { r.slots[0].reviewRevision = null; }]) {
    const ref = reference(); mutate(ref); assert.throws(() => validateReference(ref, owner, projectId));
  }
});
test('evidence projection removes all unapproved data and rejects unsafe metadata', () => {
  const row = { name: 'success', status: 'PASS', recordId: 'record', correlationId: 'cid', count: 3,
    body: 'body secret', text: 'source secret', email: 'secret@example.test', headers: { cookie: 'secret' }, password: 'secret',
    SQL: 'secret', idempotencyKey: 'secret', fields: ['secret'], provider: 'secret', error: 'secret' };
  assert.deepEqual(safeRow(row), { name: 'success', status: 'PASS', recordId: 'record', correlationId: 'cid', count: 3 });
  for (const patch of [{ name: 'contains email@example.test' }, { correlationId: 'Bearer secret' }, { count: -1 }, { actor: 'real name' }, { status: 'SKIPPED' }]) {
    assert.throws(() => safeRow({ ...row, ...patch }));
  }
});
test('unexecuted coverage and incomplete sources cannot turn into PASS; cleanup dominates', () => {
  const all = required.map(name => ({ name, status: 'PASS' })); assert.equal(resultStatus(all), 'PASS');
  assert.equal(resultStatus(all.slice(1)), 'INCOMPLETE');
  assert.equal(resultStatus([...all, { name: 'audit-rollback', status: 'NOT_RUN' }]), 'INCOMPLETE');
  assert.equal(resultStatus(all.map(r => r.name === 'audit-rollback' ? { ...r, status: 'NOT_RUN' } : r)), 'INCOMPLETE');
  assert.equal(resultStatus([...all, { name: 'x', status: 'FAIL' }]), 'FAIL');
  assert.equal(resultStatus(all, [{ name: 'temporary', status: 'CLEANUP_REQUIRED' }]), 'FAIL');
  assert.equal(resultStatus(all, [{ name: 'temporary', status: 'REMOVED' }]), 'PASS');
});
test('windows are UTC durations including leap/daylight boundaries; scope metadata is trusted only by equality', () => {
  for (const days of [7, 30, 90]) {
    const w = windowFor(days, '2024-03-31T00:00:00.000Z'); assert.equal(Date.parse(w.to) - Date.parse(w.from), days * 86400000);
  }
  assert.equal(window.from, '2026-11-22T00:00:00.000Z'); assert.throws(() => windowFor(8, asOf));
  assertMetadata(metadata, scope, window);
  for (const patch of [{ from: asOf }, { to: window.from }, { synthetic: false }, { enterpriseId: 'foreign' }, { recordVisibility: 'enterprise' }, { timeZone: 'UTC' }]) {
    assert.throws(() => assertMetadata({ ...metadata, ...patch }, scope, window));
  }
});
test('saved quote evidence uses UTF16/occurrence, exact keys and matching human identity', () => {
  assertSuggestion(suggestion, draft); assertReview(review, suggestion, 1);
  for (const patch of [{ start: 6, end: 9 }, { occurrence: 1 }, { quote: 'invented' }, { start: 8 }, { occurrence: 0 }, { password: 'secret' }]) {
    const s = structuredClone(suggestion); Object.assign(s.items[0], patch); assert.throws(() => assertSuggestion(s, draft));
  }
  const overlap = { ...suggestion, items: [{ ...suggestion.items[0], quote: 'AA', occurrence: 2, start: 1, end: 3 }] };
  assertSuggestion(overlap, { ...draft, text: 'AAA' });
  assert.throws(() => assertSuggestion({ ...suggestion, items: [] }, draft));
  assert.throws(() => assertSuggestion(suggestion, { ...draft, fields: [{ id: 'field', label: 'L', value: 'V', provenance: 'ai' }] }));
  assert.throws(() => assertReview({ ...review, items: [{ ...review.items[0], kind: 'data-gap' }] }, suggestion, 1));
  assert.throws(() => assertReview({ ...review, revision: 2 }, suggestion, 1));
});
function dataSet() {
  const record = (id, kind, ownerMemberId = scope.memberId, patch = {}) => ({ id, projectId, enterpriseId: scope.enterpriseId, kind, status: 'active', synthetic: true, ownerMemberId, createdAt: window.from, ...patch });
  const records = [record('trade-own', 'trade-document'), record('trade-assigned', 'trade-document', 'operator'),
    record('trade-private', 'trade-document', 'operator'), record('trade-disabled', 'trade-document', scope.memberId, { status: 'disabled' }),
    record('trade-real', 'trade-document', scope.memberId, { synthetic: false }), record('trade-other', 'trade-document', scope.memberId, { enterpriseId: 'foreign' }),
    record('trade-end', 'trade-document', scope.memberId, { createdAt: window.to }), record('trade-before', 'trade-document', scope.memberId, { createdAt: '2026-11-21T23:59:59.999Z' }),
    record('market', 'marketing-task')];
  const assignment = { projectId, enterpriseId: scope.enterpriseId, recordId: 'trade-assigned', memberId: scope.memberId };
  const result = { generationId: 'generation', recordId: 'market', projectId, enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId,
    status: 'succeeded', resultRevision: 2, revision: 1, createdAt: window.from, runMatches: true, promptMatches: true };
  const campaign = { id: 'campaign', recordId: 'market', projectId, enterpriseId: scope.enterpriseId, synthetic: true, status: 'draft', versionMatches: true, createdAt: window.from };
  const recognized = { id: 'recognized-valid', recordId: 'trade-assigned', projectId, enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId,
    createdAt: window.from, runMatches: true, runStatus: 'succeeded', promptVersion: 'itrade-trade-recognition/v1', parseErrorCode: null,
    sourceDraft: draft, suggestion: { documentType: 'contract', summary: 'Recognized', fields: [{ id: 'field', label: 'Field', value: 'ABA', quote: 'ABA', occurrence: 2, start: 7, end: 10 }] } };
  return { records, assignments: [assignment, assignment, { ...assignment, projectId: 'foreign', recordId: 'trade-private' }],
    marketingIds: ['market'], tradeIds: records.filter(r => r.kind === 'trade-document').map(r => r.id),
    results: [result, result, { ...result, revision: 2 }, { ...result, revision: 3 }, { ...result, generationId: 'bad', runMatches: false }],
    reports: [{ id: 'report1', recordId: 'trade-own', createdAt: window.from }, { id: 'report2', recordId: 'trade-private', createdAt: window.from }],
    campaigns: [campaign, { ...campaign, id: 'published', status: 'published' }, { ...campaign, id: 'no-version', versionMatches: false }],
    recognitions: [recognized, recognized, { ...recognized, id: 'invalid-newer', createdAt: '2026-11-28T00:00:00.000Z', suggestion: null },
      { ...recognized, id: 'failed', recordId: 'trade-own', runStatus: 'failed' }, { ...recognized, id: 'foreign-run', recordId: 'trade-own', runMatches: false }] };
}
test('six metric oracle filters actual parent ACL, time boundaries, child bindings and duplicates independently', () => {
  const data = dataSet();
  assert.deepEqual(visibleRecords(data.records, data.assignments, scope).map(r => r.id), ['trade-own', 'trade-assigned', 'trade-end', 'trade-before', 'market']);
  assert.deepEqual(recomputeMetric('trade-documents', data, scope, window).map(r => r.id), ['trade-own', 'trade-assigned']);
  assert.deepEqual(recomputeMetric('marketing-tasks', data, scope, window).map(r => r.id), ['market']);
  assert.deepEqual(recomputeMetric('marketing-results', data, scope, window).map(r => r.id), ['generation:2', 'generation:1']);
  assert.deepEqual(recomputeMetric('recognized-documents', data, scope, window).map(r => r.id), ['recognized-valid']);
  assert.deepEqual(recomputeMetric('review-reports', data, scope, window).map(r => r.id), ['report1']);
  assert.deepEqual(recomputeMetric('campaign-drafts', data, scope, window).map(r => r.id), ['campaign']);
  assert.equal(recomputeMetric('trade-documents', data, { ...scope, role: 'operator' }, window).length, 3);
  const unassigned = { ...data, assignments: [] }; assert.equal(recomputeMetric('trade-documents', unassigned, scope, window).length, 1);
  assert.equal(recomputeMetric('recognized-documents', unassigned, scope, window).length, 0);
});
test('pagination verifies empty tail, order, totals, duplicate IDs, safe href and exact item/response DTO', () => {
  const expected = recomputeMetric('trade-documents', dataSet(), scope, window);
  const item = row => ({ ...row, title: 'Internal synthetic title', href: '/ai-itrade/trade-documents?recordId=' + row.recordId });
  const page = { ...metadata, metricId: 'trade-documents', items: [item(expected[0])], total: 2, page: 1, pageSize: 1 };
  assertPage(page, expected, 1, 1); assertPage({ ...page, page: 3, items: [] }, expected, 3, 1);
  for (const patch of [{ total: 1 }, { page: 2 }, { pageSize: 100 }, { items: [item(expected[1])] }, { secret: 'leak' },
    { items: [{ ...item(expected[0]), source: 'leak' }] }, { items: [{ ...item(expected[0]), href: 'https://example.test/' }] }]) {
    assert.throws(() => assertPage({ ...page, ...patch }, expected, 1, 1));
  }
});
test('metric readiness and definition metadata cannot silently substitute an unavailable zero', () => {
  const metric = { id: 'trade-documents', label: 'Documents', value: 2, status: 'ready', definition: 'Active scoped documents', timeField: 'ai_itrade_scoped_record.created_at', dedupKey: 'recordId' };
  assertMetric(metric, true); assert.throws(() => assertMetric({ ...metric, dedupKey: 'joinRow' }, true));
  const unavailable = { ...metric, status: 'unavailable', value: null, reason: 'DATA_SOURCE_NOT_INSTALLED' };
  assertMetric(unavailable, false); assert.throws(() => assertMetric({ ...unavailable, value: 0 }, false));
});
test('analysis contract compares immutable historical source regardless of JSON key ordering', () => {
  const slot = reference().slots[0];
  const data = { analysis: { id: slot.analysisId, recordId: slot.recordId, enterpriseId: slot.enterpriseId, sourceRevision: 1, sourceIsCurrent: false,
    requestedByCurrentMember: true, runId: slot.runId, status: 'succeeded', promptVersion: 'itrade-trade-analysis/v1', parseErrorCode: null, reviewRevision: 1, createdAt: asOf, updatedAt: asOf },
    source: { revision: 1, draft }, suggestion, review, traceId: slot.traceId };
  assertAnalysis(data, slot, { draft: { text: draft.text, fields: [], documentType: draft.documentType }, currentRevision: 2 });
  assert.throws(() => assertAnalysis({ ...data, source: { revision: 2, draft } }, slot, { draft, currentRevision: 2 }));
  assert.throws(() => assertAnalysis({ ...data, analysis: { ...data.analysis, provider: 'leak' } }, slot, { draft, currentRevision: 2 }));
});
test('audit fault DDL is restricted to one original synthetic review/CID and rejects injection', () => {
  const input = { name: 'b9_fault_' + 'a'.repeat(32), projectId, enterpriseId: 'enterprise-a', memberId: scope.memberId, recordId: 'trade-own', correlationId: 'exact_cid' };
  const plan = auditFaultPlan(input);
  for (const value of [projectId, 'enterprise-a', scope.memberId, 'trade-own', 'exact_cid', "r.synthetic=true", "NEW.status='success'", "NEW.action='trade-document.analysis-review'"]) assert.ok(plan.createFunction.includes(value));
  assert.equal(plan.dropTrigger, 'DROP TRIGGER ' + input.name + ' ON public.audit_log');
  for (const field of Object.keys(input)) assert.throws(() => auditFaultPlan({ ...input, [field]: "'; DROP TABLE member_user;--" }));
});
