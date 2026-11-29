// Import and a CLI invocation without --execute never load test config, credentials, PG, HTTP or source modules.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLAN, BASE, METRICS, validateReference, assertBinding, assertDetail, publicRequest } from './plan.mjs';

export async function runAcceptance(r) {
  const { h } = r, checks = [], details = new Map(), exportCoverage = { adminAttachment: 0, userDenied: 0 };
  let stage = 'private-reference', status = 'FAIL', before;
  const check = (name, metadata = {}) => checks.push({ name, status: 'PASS', ...metadata });
  async function routes(member, prefix, slot, enterpriseId, expected, page = 1) {
    const query = '?enterpriseId=' + encodeURIComponent(enterpriseId);
    for (const [route, path] of [['list', BASE + query + '&page=' + page + '&pageSize=100'],
      ['detail', BASE + '/' + slot.id + query], ['export', BASE + '/' + slot.id + '/export' + query]]) {
      stage = prefix + '_' + route;
      if (member === null) await h.anonymous(stage, path, expected);
      else await h.client(member, stage, path, expected);
      check(stage, { expected, layer: prefix });
    }
  }
  try {
    const ref = validateReference(await r.readReference(), h), { slots, acceptance: a } = ref;
    // ALL bindings and negative fixtures are checked before login, replay or temporary writes.
    stage = 'database-preflight'; await r.preflight(ref);
    before = await r.accounting();
    for (const slot of slots) assertBinding(await r.binding(slot), slot, h);
    const actors = [...new Set([...slots.map(s => s.member), a.ownerPeerMember, a.crossEnterpriseMember])];
    assert.ok(actors.length <= 6, 'Original helper permits at most six logins; no retries');
    for (const actor of actors) { stage = 'login_' + actor; await h.login(actor); }
    await routes(null, 'anonymous', slots[0], slots[0].enterpriseId, 401);
    await routes(a.crossEnterpriseMember, 'cross_enterprise', slots[0], slots[0].enterpriseId, 403);
    await routes(slots[0].member, 'forged_enterprise', slots[0], a.forgedEnterpriseId, 403);
    for (const slot of slots) {
      const name = slot.questionId, query = '?enterpriseId=' + encodeURIComponent(slot.enterpriseId);
      stage = name + '_history'; const history = await r.history(slot);
      const seen = [];
      for (let page = 1; page <= Math.max(1, Math.ceil(history.length / 100)); page++) {
        const result = (await h.client(slot.member, name + '_history_' + page, BASE + query + '&page=' + page + '&pageSize=100', 200)).data;
        assert.equal(result.total, history.length); assert.equal(result.page, page); assert.equal(result.pageSize, 100);
        seen.push(...result.items.map(item => item.id));
      }
      assert.deepEqual(seen, history); check(name + '_own_history', { total: history.length });
      stage = name + '_detail'; const detail = (await h.client(slot.member, name + '_detail', BASE + '/' + slot.id + query, 200)).data;
      assertDetail(detail, slot); details.set(slot.id, detail);
      const binding = await r.binding(slot); assertBinding(binding, slot, h);
      assert.deepEqual(detail.snapshot, binding.snapshot); assert.deepEqual(detail.answer, binding.answer);
      assert.equal(detail.question.traceId, binding.traceId); await r.originalRun(slot, detail);
      stage = name + '_metrics'; const recalculated = await r.recompute(slot, detail.snapshot);
      for (const metric of detail.snapshot.metrics) assert.equal(metric.value, recalculated.counts[metric.id]);
      assert.deepEqual([...detail.snapshot.sourceRecordIds].sort(), recalculated.sourceRecordIds);
      stage = name + '_overview';
      const overview = (await h.client(slot.member, name + '_overview', '/client/plugins/ai-itrade/business-overview' + query
        + '&days=' + detail.snapshot.days + '&asOf=' + encodeURIComponent(detail.snapshot.asOf), 200)).data;
      assert.equal(overview.from, detail.snapshot.from); assert.equal(overview.to, detail.snapshot.to);
      assert.equal(overview.recordVisibility, detail.snapshot.recordVisibility); assert.equal(overview.synthetic, true);
      assert.deepEqual(overview.metrics.map(m => m.id), METRICS);
      for (const m of overview.metrics) { assert.equal(m.status, 'ready'); assert.equal(m.value, recalculated.counts[m.id]); }
      check(name + '_original_metrics_run_trace_sources', { id: slot.id, runId: slot.runId, traceId: detail.question.traceId,
        metrics: detail.snapshot.metrics.map(({ id, value }) => ({ id, value })), sourceCount: detail.snapshot.sourceRecordIds.length });
      stage = name + '_export_context';
      const { data: context } = await h.client(slot.member, stage, '/client/plugins/ai-itrade/enterprise-context' + query, 200);
      assert.equal(context.enterprise.id, slot.enterpriseId); assert.ok(['admin', 'operator', 'user'].includes(context.enterprise.role));
      const allowed = context.enterprise.rights.export, role = context.enterprise.role; assert.equal(typeof allowed, 'boolean');
      stage = name + '_export';
      if (allowed) {
        const file = await h.client(slot.member, stage, BASE + '/' + slot.id + '/export' + query, 200, { bytes: true });
        assert.match(file.response.headers.get('content-disposition') ?? '', /^attachment; filename="business-question\.json"$/);
        assert.match(file.response.headers.get('content-type') ?? '', /^application\/json(?:;|$)/);
        assert.match(file.response.headers.get('cache-control') ?? '', /private.*no-store/);
        assert.equal(file.response.headers.get('x-content-type-options'), 'nosniff');
        const exported = JSON.parse(file.buffer.toString('utf8'));
        assert.equal(exported.format, 'ai-itrade-business-question/v1');
        assert.deepEqual(exported.question, detail.question); assert.deepEqual(exported.snapshot, detail.snapshot); assert.deepEqual(exported.answer, detail.answer);
        check(name + '_export_allowed', { id: slot.id, role, exportAllowed: true, expected: 200, attachment: true });
        if (role === 'admin') exportCoverage.adminAttachment++;
      } else {
        const denied = await h.client(slot.member, stage, BASE + '/' + slot.id + '/export' + query, 403);
        assert.equal(denied.response.headers.get('content-disposition'), null); assert.equal(denied.data, null);
        check(name + '_export_denied', { id: slot.id, role, exportAllowed: false, expected: 403, attachment: false });
        if (role === 'user') exportCoverage.userDenied++;
      }
      // A successful, fully bound row is REQUIRED immediately before either POST. No refresh/admission path exists here.
      stage = name + '_replay_preflight'; assertBinding(await r.binding(slot), slot, h);
      stage = name + '_replay';
      const replay = (await h.client(slot.member, name + '_replay', BASE, 201, { method: 'POST',
        body: { enterpriseId: slot.enterpriseId, questionId: slot.questionId, requestKey: slot.requestKey } })).data;
      assert.deepEqual(replay, detail); assertBinding(await r.binding(slot), slot, h); check(stage, { originalRunReused: true });
      stage = name + '_conflict_preflight'; assertBinding(await r.binding(slot), slot, h);
      stage = name + '_conflict';
      await h.client(slot.member, name + '_conflict', BASE, 409, { method: 'POST', body: {
        enterpriseId: slot.enterpriseId, questionId: slot.questionId === 'q1' ? 'q2' : 'q1', requestKey: slot.requestKey } });
      check(stage, { expected: 409 });
      assert.deepEqual(await r.accounting(), before, 'Original AI owners changed; stop, never retry with another key');
    }
    stage = 'export-permission-coverage'; assert.ok(exportCoverage.adminAttachment >= 1 && exportCoverage.userDenied >= 1);
    check(stage, exportCoverage);
    const owned = slots.find(s => s.id === a.assignment.slotId), query = '?enterpriseId=' + owned.enterpriseId;
    stage = 'other_owner_list';
    const peerHistory = await r.history({ ...owned, member: a.ownerPeerMember });
    const peer = (await h.client(a.ownerPeerMember, stage, BASE + query + '&pageSize=100', 200)).data;
    assert.equal(peer.total, peerHistory.length); assert.deepEqual(peer.items.map(s => s.id), peerHistory.slice(0, 100));
    assert.ok(!peer.items.some(s => s.id === owned.id));
    for (const route of ['detail', 'export']) {
      stage = 'other_owner_' + route;
      await h.client(a.ownerPeerMember, stage, BASE + '/' + owned.id + (route === 'export' ? '/export' : '') + query, 404);
      check(stage, { expected: 404, layer: 'owner-filter-after-gate' });
    }
    for (const [kind, temporary] of [['membership', r.temporaryMembership], ['assignment', r.temporaryAssignment]]) {
      const slot = slots.find(s => s.id === a[kind].slotId), history = await r.history(slot);
      const offset = history.indexOf(slot.id); assert.ok(offset >= 0);
      stage = kind + '_prepare';
      let requestFailureStage;
      try {
        await temporary(ref, async () => {
          try { await routes(slot.member, kind + '_revoked', slot, slot.enterpriseId, 403, Math.floor(offset / 100) + 1); }
          catch (error) { requestFailureStage = stage; throw error; }
        }, phase => { stage = kind + '_' + phase; });
      } catch (error) {
        // Preserve the original HTTP failure when compensation succeeded; a failed restore keeps its own stage.
        if (stage === kind + '_restored' && requestFailureStage) stage = requestFailureStage;
        throw error;
      }
      stage = kind + '_restored';
      const restored = (await h.client(slot.member, stage, BASE + '/' + slot.id + '?enterpriseId=' + slot.enterpriseId, 200)).data;
      assert.deepEqual(restored, details.get(slot.id)); check(stage, { exactCompensation: true });
    }
    stage = 'final-no-paid-execution'; assert.deepEqual(await r.accounting(), before); check(stage, { newRuns: 0, newTraces: 0, newReservations: 0 });
    status = 'PASS';
  } catch { checks.push({ name: stage, status: 'FAIL' }); }
  // Even a failed HTTP/cleanup path verifies owner accounting, without another API or model request.
  if (before) {
    try { assert.deepEqual(await r.accounting(), before); }
    catch { status = 'FAIL'; checks.push({ name: 'final-original-accounting-changed-or-unavailable', status: 'FAIL' }); }
  }
  const requests = h.requests.map(publicRequest), evidence = { status, stage,
    actualSqlHttp: r.executionState?.() ?? { sql: 'UNIT_TEST_ONLY', http: 'UNIT_TEST_ONLY' }, liveModels: false,
    newModelCallsExpected: 0, checks, requests, lastRequest: requests.at(-1) ?? null };
  try { await r.writeEvidence(evidence); }
  catch { evidence.status = 'FAIL'; evidence.stage = 'evidence-write-failed'; }
  return evidence;
}
export async function main(args = process.argv.slice(2)) {
  if (args.length === 0) return { status: 'NOT_RUN', actualSqlHttp: 'NOT_RUN', liveModels: false, plan: PLAN };
  assert.deepEqual(args, ['--execute'], 'Only --execute is accepted; no live-models, refresh or automatic new keys');
  const { createRuntime } = await import('./runtime.mjs');
  return runAcceptance(await createRuntime());
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await main(); console.log(JSON.stringify(result));
    if (result.status === 'FAIL') process.exitCode = 1;
  } catch {
    console.error(JSON.stringify({ status: 'FAIL', stage: 'runtime-preflight', actualSqlHttp: 'NOT_CONFIRMED', liveModels: false })); process.exitCode = 1;
  }
}
