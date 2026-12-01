// Root-only real business verification. Replays only the original terminal request; no fresh generation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
import { withTestDatabase } from './test-database.mjs';
import { temporaryAuditFault } from './b11-publication-acceptance/temporary.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), ref = JSON.parse(readFileSync(resolve(h.directory, 'B20-plan-success-reference.json'), 'utf8'));
const submitted = JSON.parse(readFileSync(resolve(h.directory, 'B20-native-submit-body.json'), 'utf8')).body;
const a = h.fixture.enterprises[0], b = h.fixture.enterprises[1], base = '/client/plugins/ai-itrade/marketing-tasks/' + ref.recordId + '/plans';
const qs = '?enterpriseId=' + a.id, checks = [], cleanup = [];
let sequence = 0, stage = 'terminal-request', failure, fault;
const name = () => 'plan_live_' + (++sequence);
const get = async (suffix, expected = 200, actor = 0) => (await h.client(actor, name(), base + suffix, expected)).data;
const save = (content, expectedRevision, expected = 201) => h.client(0, name(), base + '/' + ref.planId + '/versions', expected,
  { method: 'POST', body: { enterpriseId: a.id, expectedRevision, content } }).then(r => r.data);
const detail = () => get('/' + ref.planId + qs);
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const budget = async () => (await h.sql(`SELECT b.id,b.run_key,b.used_nanos::text,count(q.id)::int AS slots FROM ai_evaluation_budget_run b
 LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id WHERE b.project_id=$1 AND b.kind='application' GROUP BY b.id`, [h.projectId])).rows;
async function withoutPermission(code, operation) {
  const [g] = (await h.sql(`SELECT g.id,g.updated_at::text AS stamp FROM client_workspace_membership m
   JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
   JOIN client_workspace_permission p ON p.id=g.permission_id AND p.code=$3 AND p.status='active' AND p.deleted_at IS NULL
   WHERE m.member_id=$1 AND m.workspace_id=$2 AND m.status='active' AND m.deleted_at IS NULL`, [h.actor(0).id, a.workspaceId, code])).rows;
  assert.ok(g); const marker = new Date().toISOString(), receipt = { name: code, status: 'CLEANUP_REQUIRED' }; cleanup.push(receipt);
  assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [g.id, marker, g.stamp])).rowCount, 1);
  try { await operation(); } finally {
    assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [g.id, marker, g.stamp])).rowCount, 1);
    receipt.status = 'RESTORED_EXACT_PRETEST';
  }
}
try {
  for (const actor of [0, 1, 2, 4]) await h.login(actor);
  const beforeBudget = await budget(); assert.equal(beforeBudget.length, 1); assert.equal(beforeBudget[0].slots, 44);
  let current = await detail(); assert.equal(current.plan.resultRevision, 2); assert.equal(hash(current.versions.find(v => v.revision === 1)), ref.originalHash);
  const replay = (await h.client(0, name(), base, 201, { method: 'POST', body: submitted })).data;
  assert.equal(replay.plan.planId, ref.planId); assert.equal(replay.plan.resultRevision, 2);
  const list = await get(qs + '&pageSize=1'); assert.equal(list.items.length, 1); assert.equal(list.total, 2);
  const second = await get(qs + '&page=2&pageSize=1'); assert.equal(second.total, 2); assert.equal(second.items[0].status, 'failed');
  assert.equal(second.items[0].resultRevision, 0); assert.equal((await get('/' + second.items[0].planId + qs)).versions.length, 0);
  assert.deepEqual((await get(qs + '&page=3&pageSize=1')).items, []);
  const sources = await get('/sources' + qs + '&pageSize=100'), different = sources.items.find(s => s.kind === 'private' && s.sourceId !== ref.sourceId);
  assert.ok(different);
  await h.client(0, name(), base, 409, { method: 'POST', body: { ...submitted, sources: [{ kind: 'private', documentId: different.documentId, sourceRevision: different.sourceRevision }] } });
  checks.push('same terminal request replays without inference; changed binding 409; failed supplier output retained without result; real pagination');
  stage = 'read-export-security';
  await h.anonymous(name(), base + '/' + ref.planId + qs, 401);
  const exportPath = '/' + ref.planId + '/versions/2/export' + qs;
  await h.anonymous(name(), base + exportPath, 401);
  await get('/' + ref.planId + '?enterpriseId=' + b.id, 403);
  await get('/' + ref.planId + qs, 403, 4); await get('/' + ref.planId + qs, 403, 2);
  await get('/' + ref.planId + qs, 404, 1); await get(exportPath, 404, 1);
  const exported = await h.client(0, name(), base + exportPath, 200);
  assert.match(exported.response.headers.get('content-disposition'), /^attachment; filename="marketing-plan.json"$/);
  assert.equal(exported.data.version.revision, 2); assert.equal(exported.data.version.content.observations[0].text, ref.corrected);
  for (const o of exported.data.version.content.observations) assert.equal(ref.sourceContent.slice(o.start, o.end), o.quote);
  await withoutPermission('plugin.ai-itrade.enterprise.export', async () => { await get(exportPath, 403); await detail(); });
  await withoutPermission('workspace.knowledge.query', async () => { await get('/' + ref.planId + qs, 403); await get(exportPath, 403); await get(qs, 403); });
  checks.push('actual selected-version attachment and exact source offsets; anonymous, cross enterprise/user, private source and export/query revocation deny');
  stage = 'audit-atomicity-and-concurrent-save';
  const content = structuredClone(current.versions[0].content);
  await save({ ...content, observations: [{ ...content.observations[0], quote: 'FORGED' }] }, 2, 400);
  const auditName = name(); fault = temporaryAuditFault(withTestDatabase, [h.invocation + '_' + auditName], cleanup); await fault.install();
  await h.client(0, auditName, base + '/' + ref.planId + '/versions', 503, { method: 'POST', body: { enterpriseId: a.id, expectedRevision: 2, content } });
  await fault.remove(); fault = null;
  assert.equal((await detail()).plan.resultRevision, 2);
  const exportName = name(); fault = temporaryAuditFault(withTestDatabase, [h.invocation + '_' + exportName], cleanup); await fault.install();
  await h.client(0, exportName, base + exportPath, 503); await fault.remove(); fault = null;
  const changed = structuredClone(content); changed.nextSteps[0] = 'B20 合成人工复核：先核实交期、价格和保修条款，再安排后续内容。';
  const races = await Promise.all([save(changed, 2, [201, 409]), save(changed, 2, [201, 409])]);
  assert.equal(races.filter(Boolean).length, 1);
  current = await detail(); assert.equal(current.plan.resultRevision, 3); assert.equal(current.versions.length, 3);
  assert.equal(hash(current.versions.find(v => v.revision === 1)), ref.originalHash);
  assert.equal(current.versions.find(v => v.revision === 2).content.observations[0].text, ref.corrected);
  checks.push('forged quote rejected; actual audit failure rolls back version and denies attachment; concurrent expected revision produces one append and one 409; old versions unchanged');
  stage = 'current-member-and-relogin';
  const marker = new Date().toISOString();
  assert.equal((await h.sql(`UPDATE client_workspace_membership SET disabled_at=$3::timestamp
    WHERE workspace_id=$1 AND member_id=$2 AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL`, [a.workspaceId, h.actor(0).id, marker])).rowCount, 1);
  try { await get('/' + ref.planId + qs, 403); await get(exportPath, 403); }
  finally { assert.equal((await h.sql(`UPDATE client_workspace_membership SET disabled_at=NULL WHERE workspace_id=$1 AND member_id=$2
    AND disabled_at=$3::timestamp AND status='active' AND deleted_at IS NULL AND removed_at IS NULL`, [a.workspaceId, h.actor(0).id, marker])).rowCount, 1);
    cleanup.push({ name: 'active-member-pretest', status: 'RESTORED_EXACT_PRETEST' }); }
  await h.login(0, true); assert.equal((await detail()).plan.resultRevision, 3);
  const audits = (await h.sql(`SELECT action,status FROM audit_log WHERE module='ai-itrade-business'
   AND action LIKE 'marketing-task.plan-%' AND request_summary->>'correlationId'=ANY($1::text[])`, [h.requests.map(r => r.correlationId)])).rows;
  assert.ok(audits.some(x => x.status === 'success') && audits.some(x => x.status === 'failed'));
  assert.deepEqual(await budget(), beforeBudget);
  checks.push('same-session invalid member denied; exact temporary state restored; actual relogin reads version3 and original audit/CID; all HTTP checks add zero model requests');
  h.persist('B20-plan-final-reference.json', { ...ref, latestRevision: 3, latest: current, concurrentEdit: changed });
} catch (error) { failure = { stage, reason: String(error.message).split('\n')[0].slice(0, 200) }; }
finally { try { await fault?.remove(); } catch { failure = { stage: 'cleanup', reason: 'EXACT_CLEANUP_FAILED' }; } }
const result = { status: failure ? 'FAIL' : 'PASS', ...failure, checks, requests: h.requests, cleanup, newModelRequests: 0,
  simulatedOnlyCases: ['in-flight supplier callback revocation and unknown result use service fault fixtures, not additional supplier calls'] };
writeFileSync(resolve(h.root, '.artifacts/itrade-test/B20-plan-http.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, ...failure, checks: checks.length, requests: h.requests.length, newModelRequests: 0 }));
if (failure) process.exitCode = 1;
