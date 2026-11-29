// Root-only. Default reuses original analysis bindings; explicit --live-models admits at most three synthetic Runs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';

const args = process.argv.slice(2); assert.ok([['--execute'], ['--execute', '--live-models']].some(value => JSON.stringify(value) === JSON.stringify(args)));
const live = args.includes('--live-models'), h = await createB9TestHttp();
const refPath = resolve(h.directory, 'B9-analysis-reference.json'), artifact = resolve(h.root, '.artifacts/itrade-test/B9-analysis-probe.json');
const previous = JSON.parse(readFileSync(resolve(h.directory, 'b8-trade-recognition-reference.json'), 'utf8'));
assert.equal(previous.instanceId, h.owner.instanceId); assert.equal(previous.projectId, h.projectId);
const ref = existsSync(refPath) ? JSON.parse(readFileSync(refPath, 'utf8')) : { instanceId: h.owner.instanceId, projectId: h.projectId,
  slots: previous.slots.map((source, index) => ({ type: source.type, recordId: source.recordId, enterpriseId: source.enterpriseId,
    member: [1, 2, 0][index], idempotencyKey: 'b9-analysis-' + randomUUID() })) };
assert.equal(ref.instanceId, h.owner.instanceId); assert.equal(ref.projectId, h.projectId); assert.equal(ref.slots.length, 3);
const persist = () => h.persist('B9-analysis-reference.json', { slots: ref.slots });
const checks = []; let stage = 'preflight', status = 'FAIL'; persist();
async function quota() {
  const { rows: [result] } = await h.sql(`SELECT count(*)::int AS slots,
    count(*) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS batch
    FROM ai_evaluation_budget_reservation q JOIN ai_evaluation_budget_run b ON b.id=q.run_id
    WHERE b.project_id=$1 AND b.run_key='application:2026-11'`, [h.projectId, '2026-11-28T23:05:28Z']);
  assert.ok(result.slots <= 32 && result.batch <= 10); return result;
}
try {
  const before = await quota();
  for (const [index, slot] of ref.slots.entries()) {
    const name = 's' + index; stage = name + '_login'; await h.login(slot.member);
    const prefix = '/client/plugins/ai-itrade/trade-documents/' + slot.recordId;
    stage = name + '_source'; const { data: source } = await h.client(slot.member, name + '_source', prefix + '?enterpriseId=' + slot.enterpriseId, 200);
    assert.equal(source.synthetic, true); assert.equal(source.draft.documentType, slot.type);
    if (!slot.sourceRevision) { slot.sourceRevision = source.revision; persist(); }
    const { rows } = await h.sql(`SELECT id,ai_run_id FROM ai_itrade_trade_analysis WHERE project_id=$1 AND enterprise_id=$2
      AND record_id=$3 AND requester_member_id=$4 AND source_revision=$5 ORDER BY created_at,id`,
    [h.projectId, slot.enterpriseId, slot.recordId, h.actor(slot.member).id, slot.sourceRevision]);
    if (!slot.analysisId && rows.length === 1) { slot.analysisId = rows[0].id; slot.runId = rows[0].ai_run_id; persist(); }
    let current;
    if (!slot.analysisId) {
      assert.ok(live && !slot.admissionRequested, 'Explicit paid admission or unresolved previous request');
      const count = await quota(); assert.ok(count.slots < 32 && count.batch < 10);
      stage = name + '_admission'; slot.admissionRequested = true; persist();
      current = (await h.client(slot.member, name + '_admission', prefix + '/analyses', 201,
        { method: 'POST', body: { enterpriseId: slot.enterpriseId, expectedRevision: slot.sourceRevision, idempotencyKey: slot.idempotencyKey } })).data;
      slot.analysisId = current.analysis.id; slot.runId = current.analysis.runId; persist();
    } else current = (await h.client(slot.member, name + '_read', prefix + '/analyses/' + slot.analysisId + '?enterpriseId=' + slot.enterpriseId, 200)).data;
    if (!live) assert.ok(current.analysis.runId, 'Unbound analysis requires explicit paid-admission mode');
    for (let poll = 0; poll < 60 && (!current.suggestion || !current.traceId); poll++) {
      stage = name + '_original_run'; assert.ok(!['failed', 'unknown'].includes(current.analysis.status) && !current.analysis.parseErrorCode);
      if (poll) await new Promise(done => setTimeout(done, 1000));
      current = (await h.client(slot.member, name + '_refresh_' + poll, prefix + '/analyses/' + slot.analysisId + '/refresh', 201,
        { method: 'POST', body: { enterpriseId: slot.enterpriseId } })).data;
      slot.runId = current.analysis.runId; if (current.traceId) slot.traceId = current.traceId; persist();
    }
    stage = name + '_evidence'; assert.equal(current.analysis.status, 'succeeded'); assert.equal(current.analysis.parseErrorCode, null);
    assert.ok(current.traceId && current.suggestion?.items.length >= 1);
    assert.equal(current.source.revision, slot.sourceRevision);
    for (const item of current.suggestion.items) assert.equal(current.source.draft.text.slice(item.start, item.end), item.quote);
    slot.runId = current.analysis.runId; slot.traceId = current.traceId; persist();
    if (current.analysis.reviewRevision === 0) {
      stage = name + '_human_version';
      const review = { summary: '合成验收人工确认：' + current.suggestion.summary.slice(0, 1150),
        items: current.suggestion.items.map(({ id, kind, title, detail }) => ({ id, kind, title,
          detail: detail.slice(0, 460) + '（合成验收更正，仍需人工核实）' })) };
      current = (await h.client(slot.member, name + '_human_version', prefix + '/analyses/' + slot.analysisId + '/review', 201,
        { method: 'POST', body: { enterpriseId: slot.enterpriseId, expectedReviewRevision: 0, review } })).data;
    }
    slot.reviewRevision ??= 1; persist(); stage = name + '_report';
    const { data: report } = await h.client(slot.member, name + '_report', prefix + '/reports', 201, { method: 'POST', body: {
      enterpriseId: slot.enterpriseId, sourceRevision: slot.sourceRevision, analysisId: slot.analysisId, analysisRevision: slot.reviewRevision } });
    assert.equal(report.formatVersion, 3); assert.equal(report.snapshot.analysis.runId, slot.runId);
    assert.equal(report.snapshot.analysis.review.revision, slot.reviewRevision); slot.reportId = report.id; persist();
    const { data: context } = await h.client(slot.member, name + '_rights', '/client/plugins/ai-itrade/enterprise-context?enterpriseId=' + slot.enterpriseId, 200);
    assert.equal(typeof context.enterprise.rights.export, 'boolean');
    slot.exportMember = context.enterprise.rights.export ? slot.member : 0;
    if (!context.enterprise.rights.export) await h.client(slot.member, name + '_no_export_grant', prefix + '/reports/' + report.id + '/export?enterpriseId=' + slot.enterpriseId, 403);
    if (slot.exportMember !== slot.member) await h.login(slot.exportMember);
    persist();
    const file = await h.client(slot.exportMember, name + '_export', prefix + '/reports/' + report.id + '/export?enterpriseId=' + slot.enterpriseId, 200, { bytes: true });
    assert.equal(JSON.parse(file.buffer).id, report.id);
    checks.push({ type: slot.type, status: 'PASS', recordId: slot.recordId, analysisId: slot.analysisId, runId: slot.runId,
      traceId: slot.traceId, sourceRevision: slot.sourceRevision, reviewRevision: slot.reviewRevision, reportId: slot.reportId, exportMember: slot.exportMember });
  }
  const after = await quota(); if (!live) assert.equal(after.slots, before.slots);
  status = 'PASS';
} catch { checks.push({ status: 'FAIL', stage }); }
writeFileSync(artifact, JSON.stringify({ status, liveModels: live, checks, requests: h.requests }, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status, stage, checks: checks.length, evidence: artifact })); if (status !== 'PASS') process.exitCode = 1;
