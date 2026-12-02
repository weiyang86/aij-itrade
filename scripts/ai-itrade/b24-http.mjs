// Root-only original target-guarded local HTTP acceptance. No provider calls or grants.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createB9TestHttp } from './b9-test-http.mjs';
import { withTestDatabase } from './test-database.mjs';
import { temporaryAuditFault } from './b11-publication-acceptance/temporary.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), enterprise = h.fixture.enterprises[0].id;
const base = '/client/plugins/ai-itrade/lakehouse-governance', qs = '?enterpriseId=' + enterprise;
const checks = [], cleanup = [], key = 'b24-' + randomUUID(); let seq = 0, fault;
const name = () => 'gov_' + (++seq);
const get = async (actor = 0, suffix = '', expected = 200) => (await h.client(actor, name(), base + suffix + qs, expected)).data;
const post = async (actor, path, body, expected = 201) => h.client(actor, name(), base + path, expected, { method: 'POST', body: { enterpriseId: enterprise, ...body } });
const count = async actor => (await h.sql('SELECT count(*)::int AS total FROM ai_itrade_lakehouse_governance_run WHERE project_id=$1 AND enterprise_id=$2 AND member_id=$3', [h.projectId, enterprise, h.actor(actor).id])).rows[0].total;
const pass = name => checks.push({ name, status: 'PASS' });
try {
  for (const actor of [0, 1, 2, 5]) await h.login(actor);
  await h.anonymous(name(), base + qs, 401);
  await get(5, '', 403); await get(2, '', 403);
  let a = await get(); const original = await count(0);
  assert.equal(a.mode, 'synthetic-governance/v1'); assert.equal(a.scope, 'own'); assert.equal(a.history.total, original);
  if (!original) { assert.equal(a.revision, 0); assert.equal(a.assessment.score, 75); assert.equal(a.assessment.tested, 12); }
  await get(); assert.equal(await count(0), original); pass('read-only-initial-state-anonymous-cross-enterprise-query-only-rejections');
  await post(0, '/checks', { expectedRevision: a.revision, requestKey: key + '-forged', memberId: h.actor(1).id }, 400);
  const before = a.revision, checkBody = { expectedRevision: before, requestKey: key + '-scan' };
  a = (await post(0, '/checks', checkBody)).data;
  assert.equal(a.revision, before + 1); assert.equal(a.run.rowsChanged.length, 0);
  const replay = (await post(0, '/checks', checkBody)).data;
  assert.equal(replay.idempotentReplay, true); assert.equal(replay.run.id, a.run.id); assert.equal(await count(0), original + 1);
  await post(0, '/checks', { ...checkBody, expectedRevision: a.revision }, 409);
  await post(0, '/checks', { expectedRevision: before, requestKey: key + '-stale' }, 409);
  const race = await Promise.all([1, 2].map(i => post(0, '/checks', { expectedRevision: a.revision, requestKey: key + '-race-' + i }, [201, 409])));
  assert.deepEqual(race.map(r => r.response.status).sort(), [201, 409]);
  a = await get(); assert.equal(a.revision, before + 2); pass('real-persisted-scan-replay-CAS-concurrent-single-winner');
  const beforeFault = a.revision, faultName = name();
  fault = temporaryAuditFault(withTestDatabase, [h.invocation + '_' + faultName], cleanup); await fault.install();
  await h.client(0, faultName, base + '/checks', 503, { method: 'POST', body: { enterpriseId: enterprise, expectedRevision: beforeFault, requestKey: key + '-rollback' } });
  await fault.remove(); fault = null;
  a = await get(); assert.equal(a.revision, beforeFault); assert.equal(await count(0), a.revision);
  assert.equal((await h.sql('SELECT id FROM ai_itrade_lakehouse_governance_run WHERE request_key=$1', [key + '-rollback'])).rowCount, 0);
  pass('real-audit-failure-rolls-back-state-and-immutable-run');
  let b = await get(1); const bBefore = b.revision;
  for (const id of ['source', 'country', 'event']) {
    const rule = b.rules.find(r => r.id === id);
    if (rule.failed) b = (await post(1, '/repairs/' + id, { expectedRevision: b.revision, requestKey: key + '-repair-' + id })).data;
    await post(1, '/repairs/' + id, { expectedRevision: b.revision, requestKey: key + '-repeat-' + id }, 409);
  }
  assert.equal(b.assessment.score, 100); assert.equal(b.assessment.tested, 11); assert.equal(b.assessment.isolated, 1);
  assert.equal(b.rules.find(r => r.id === 'event').rows.find(r => r.quarantined).raw.event_id, 'WA-826');
  assert.equal((await get()).revision, a.revision); assert.equal((await get(1)).revision, b.revision);
  pass('three-canonical-repairs-raw-duplicate-retained-and-four-key-member-isolation');
  const page = (await h.client(1, name(), base + qs + '&page=2&pageSize=1', 200)).data;
  assert.equal(page.history.total, b.revision); assert.equal(page.history.items.length, b.revision >= 2 ? 1 : 0);
  const exp = await get(1, '/export'); assert.equal(exp.total, b.revision); assert.match(exp.csv, /synthetic-governance\/v1/);
  await get(2, '/export', 403); await get(5, '/export', 403);
  const exportFaultName = name(); fault = temporaryAuditFault(withTestDatabase, [h.invocation + '_' + exportFaultName], cleanup); await fault.install();
  await h.client(0, exportFaultName, base + '/export' + qs, 503); await fault.remove(); fault = null;
  const audit = await h.sql("SELECT count(*)::int AS total FROM audit_log WHERE module='ai-itrade' AND action LIKE 'lakehouse_governance_%' AND user_id=$1", [h.actor(1).id]);
  assert.ok(audit.rows[0].total >= b.revision - bBefore + 1); pass('exact-pagination-audited-CSV-export-denial-and-no-byte-leak-on-audit-failure');
  const evidence = { status: 'PASS', checks, cleanup, requests: h.requests, source: 'real HTTP and original guarded PostgreSQL', newModelRequests: 0, actor0Revision: a.revision, actor1Revision: b.revision };
  writeFileSync('.artifacts/itrade-test/B24-http.json', JSON.stringify(evidence, null, 2), { mode: 0o600 }); console.log(JSON.stringify({ status: 'PASS', checks }));
} finally { if (fault) await fault.remove(); }
