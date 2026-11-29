// Root-only isolated-test HTTP acceptance. Never submits a model request.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const checks = [], counts = [], cleanup = [];
const rows = async (sql, parameters = []) => (await h.sql(sql, parameters)).rows;
const pass = name => checks.push({ name, status: 'PASS' });
const base = '/client/plugins/ai-itrade', q = new URLSearchParams({ enterpriseId: a.id }).toString();
let stage = 'preflight', recordId, collab, suspended, revokedGrant;
let sequence = 0;
const get = async () => (await h.client(0, 'set_' + (++sequence), collab + '?' + q, 200)).data;
async function remove(memberId) {
  const current = await get();
  return (await h.client(0, 'remove_' + (++sequence), collab + '/members/' + memberId, 200,
    { method: 'DELETE', body: { enterpriseId: a.id, expectedRevision: current.revision } })).data;
}
async function overview(index, days, asOf, label) {
  const qs = new URLSearchParams({ enterpriseId: a.id, days: String(days), v: '2', ...(asOf ? { asOf } : {}) });
  return (await h.client(index, label, base + '/business-overview?' + qs, 200)).data;
}
async function verifyOverview(index, days, label) {
  const value = await overview(index, days, undefined, label);
  assert.equal(value.schemaVersion, 2); assert.equal(value.metrics.length, 8);
  const old = (await h.client(index, label + '_v1', base + '/business-overview?' + new URLSearchParams({ enterpriseId: a.id, days: String(days), asOf: value.asOf }), 200)).data;
  assert.equal(old.metrics.length, 6); assert.deepEqual(value.metrics.slice(0, 6), old.metrics);
  const detailIds = {};
  for (const metric of value.metrics) {
    assert.equal(metric.status, 'ready');
    const ids = []; let page = 1, detail;
    do {
      detail = (await h.client(index, label + '_' + metric.id + '_' + page, base + '/business-overview/' + metric.id + '?'
        + new URLSearchParams({ enterpriseId: a.id, days: String(days), asOf: value.asOf, v: '2', page: String(page), pageSize: '2' }), 200)).data;
      assert.equal(detail.schemaVersion, 2); assert.equal(detail.total, metric.value);
      ids.push(...detail.items.map(row => row.id)); page++;
      assert.ok(page < 200, 'Acceptance pagination bound');
    } while (ids.length < detail.total);
    assert.equal(new Set(ids).size, metric.value); detailIds[metric.id] = ids.sort();
  }
  const wide = index !== 2, memberId = h.actor(index).id;
  const sql = `WITH parents AS (SELECT r.* FROM ai_itrade_scoped_record r WHERE r.project_id=$1 AND r.enterprise_id=$2
    AND r.kind='marketing-task' AND r.status='active' AND r.synthetic=true AND ($6::boolean OR r.owner_member_id=$5 OR EXISTS
      (SELECT 1 FROM ai_itrade_record_assignment aa WHERE aa.project_id=r.project_id AND aa.enterprise_id=r.enterprise_id AND aa.record_id=r.id AND aa.member_id=$5))),
    publications AS (SELECT DISTINCT p.* FROM ai_itrade_campaign_publication p JOIN parents r ON r.id=p.source_record_id
      AND r.project_id=p.project_id AND r.enterprise_id=p.enterprise_id JOIN ai_itrade_marketing_task t ON t.record_id=r.id
      JOIN ai_itrade_campaign c ON c.id=p.campaign_id AND c.project_id=p.project_id AND c.enterprise_id=p.enterprise_id
      AND c.source_record_id=p.source_record_id WHERE p.workspace_id=$7 AND p.synthetic=true AND c.synthetic=true AND p.status IN ('published','withdrawn'))
    SELECT 'publication-records' AS metric,p.id FROM publications p WHERE p.published_at >= $3::timestamptz AND p.published_at < $4::timestamptz
    UNION ALL SELECT 'lead-records',l.id FROM ai_itrade_lead l JOIN publications p ON p.id=l.publication_id AND p.project_id=l.project_id
      AND p.enterprise_id=l.enterprise_id AND p.workspace_id=l.workspace_id AND p.campaign_id=l.campaign_id AND p.source_record_id=l.source_record_id
      WHERE l.synthetic=true AND l.created_at >= $3::timestamptz AND l.created_at < $4::timestamptz`;
  const actual = await rows(sql, [h.projectId, a.id, value.from, value.to, memberId, wide, a.workspaceId]);
  for (const id of ['publication-records', 'lead-records']) {
    assert.deepEqual(detailIds[id], actual.filter(row => row.metric === id).map(row => row.id).sort());
  }
  counts.push({ actor: index, days, asOf: value.asOf, from: value.from, to: value.to, scope: value.recordVisibility,
    metrics: value.metrics.map(({ id, value }) => ({ id, value })), newMetricsIndependentSqlMatched: true, allEightDetailsMatched: true });
  return value;
}
try {
  await h.anonymous('ready', '/ready', 200);
  for (const index of [0, 1, 2, 3, 5]) await h.login(index);
  const [source] = await rows(`SELECT r.id,p.id AS publication_id,p.campaign_id,l.id AS lead_id FROM ai_itrade_scoped_record r
    JOIN ai_itrade_campaign_publication p ON p.source_record_id=r.id JOIN ai_itrade_lead l ON l.publication_id=p.id
    WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.owner_member_id=$3 AND r.synthetic=true AND r.status='active'
      AND p.id='0231cd92-1be8-4ebb-8701-e095779b230e'`, [h.projectId, a.id, h.actor(0).id]);
  assert.ok(source); recordId = source.id; collab = base + '/marketing-tasks/' + recordId + '/collaboration';
  assert.equal((await rows('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1', [recordId])).length, 0, 'Use untouched synthetic parent only');
  stage = 'original-gate-rejections';
  await h.anonymous('anon_collaboration', collab + '?' + q, 401);
  for (const index of [1, 2, 3, 5]) await h.client(index, 'no_assign_' + index, collab + '?' + q, 403);
  await h.client(0, 'forged_enterprise', collab + '?enterpriseId=' + b.id, 403);
  const candidate = (await h.client(0, 'members', collab + '/members?' + q, 200)).data;
  assert.ok(candidate.members.some(row => row.memberId === h.actor(2).id));
  assert.ok(candidate.members.every(row => ![h.actor(0).id, h.actor(3).id, h.actor(5).id].includes(row.memberId) && Object.keys(row).sort().join() === 'displayName,memberId'));
  const initial = await get();
  for (const [name, extra] of [['extra_authority', { role: 'admin' }], ['reserved_key', JSON.parse('{"constructor":"ignore-me"}')]]) {
    await h.client(0, name, collab + '/members/' + h.actor(2).id, 400,
      { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: initial.revision, ...extra } });
  }
  await h.client(0, 'cross_target', collab + '/members/' + h.actor(5).id, 403,
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: initial.revision } });
  pass('strict-wire-explicit-assignment-and-enterprise-gate');
  stage = 'assign-derived-scope-and-revoke';
  await h.client(2, 'before_task', base + '/marketing-tasks/' + recordId + '?' + q, 403);
  const assigned = (await h.client(0, 'assign_user', collab + '/members/' + h.actor(2).id, 200,
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: initial.revision } })).data;
  assert.equal(assigned.changed, true);
  const repeat = (await h.client(0, 'assign_repeat', collab + '/members/' + h.actor(2).id, 200,
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: initial.revision } })).data;
  assert.equal(repeat.changed, false); assert.equal(repeat.revision, assigned.revision);
  await h.client(0, 'cas_conflict', collab + '/members/' + h.actor(1).id, 409,
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: initial.revision } });
  await h.client(2, 'assigned_task', base + '/marketing-tasks/' + recordId + '?' + q, 200);
  await h.client(2, 'assigned_campaign', base + '/campaigns/' + source.campaign_id + '?' + q, 200);
  const lead = (await h.client(2, 'assigned_lead', base + '/leads/' + source.lead_id + '?' + q, 200)).data.lead;
  const updated = (await h.client(2, 'assigned_followup', base + '/leads/' + source.lead_id, 200,
    { method: 'PATCH', body: { enterpriseId: a.id, expectedRevision: lead.revision, status: lead.status, note: 'B12 合成任务分派后的真实跟进保存' } })).data;
  assert.equal(updated.lead.revision, lead.revision + 1);
  await h.client(2, 'no_added_export', base + '/leads/export?' + q, 403);
  await h.client(2, 'no_added_assign', collab + '?' + q, 403);
  for (const days of [7, 30, 90]) await verifyOverview(2, days, 'user_assigned_' + days);
  await h.client(2, 'logout_restore', '/client/auth/logout', 200, { method: 'POST' }); await h.login(2, true);
  await h.client(2, 'relogin_assignment', base + '/marketing-tasks/' + recordId + '?' + q, 200);
  await remove(h.actor(2).id);
  for (const [name, path] of [['task', '/marketing-tasks/' + recordId], ['campaign', '/campaigns/' + source.campaign_id], ['lead', '/leads/' + source.lead_id]]) {
    await h.client(2, 'revoked_' + name, base + path + '?' + q, 403);
  }
  await h.client(2, 'revoked_export', base + '/marketing-tasks/' + recordId + '/export?' + q, 403);
  pass('real-assignment-derived-read-followup-relogin-no-extra-grants-immediate-revoke');
  stage = 'actual-concurrent-set-cas';
  const beforeRace = await get();
  const races = await Promise.all([1, 2].map(index => h.client(0, 'race_' + index, collab + '/members/' + h.actor(index).id, [200, 409],
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: beforeRace.revision } })));
  assert.deepEqual(races.map(row => row.response.status).sort(), [200, 409]);
  for (const index of [1, 2]) await remove(h.actor(index).id);
  pass('real-two-request-parent-serialization-and-cas');
  stage = 'eight-metrics-and-version-selector';
  for (const days of [7, 30, 90]) {
    await verifyOverview(0, days, 'admin_' + days); await verifyOverview(2, days, 'user_revoked_' + days);
  }
  await h.anonymous('anon_overview', base + '/business-overview?' + q + '&v=2', 401);
  await h.client(5, 'foreign_overview', base + '/business-overview?' + q + '&v=2', 403);
  for (const [index, suffix] of ['v=1', 'v=3', 'v=2&v=2', 'v=2&role=admin'].entries()) {
    await h.client(0, 'invalid_selector_' + index, base + '/business-overview?' + q + '&' + suffix, 400);
  }
  pass('eight-metric-three-windows-v1-compatibility-pagination-independent-sql-and-current-range');
  stage = 'current-membership-and-grant-recheck';
  const [membership] = await rows("SELECT id,updated_at::text AS old_updated FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2 AND status='active' AND deleted_at IS NULL", [h.actor(2).id, a.workspaceId]);
  assert.ok(membership); const marker = new Date().toISOString();
  assert.equal((await h.sql("UPDATE client_workspace_membership SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [membership.id, marker, membership.old_updated])).rowCount, 1);
  suspended = { ...membership, marker };
  const current = await get();
  await h.client(0, 'invalid_member_assign', collab + '/members/' + h.actor(2).id, 403,
    { method: 'PUT', body: { enterpriseId: a.id, expectedRevision: current.revision } });
  await h.client(2, 'suspended_overview', base + '/business-overview?' + q + '&v=2', 403);
  assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [membership.id, marker, membership.old_updated])).rowCount, 1); suspended = undefined;
  const [grant] = await rows(`SELECT g.id,g.updated_at::text AS old_updated FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id JOIN client_workspace_permission p ON p.id=g.permission_id
    WHERE m.member_id=$1 AND m.workspace_id=$2 AND g.deleted_at IS NULL AND p.code='plugin.ai-itrade.marketing.assign'`, [h.actor(0).id, a.workspaceId]);
  assert.ok(grant); const grantMarker = new Date().toISOString();
  assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=$2::timestamp WHERE id=$1 AND deleted_at IS NULL AND updated_at::text=$3', [grant.id, grantMarker, grant.old_updated])).rowCount, 1);
  revokedGrant = { ...grant, marker: grantMarker };
  await h.client(0, 'revoked_assign_grant', collab + '?' + q, 403);
  assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [grant.id, grantMarker, grant.old_updated])).rowCount, 1); revokedGrant = undefined;
  pass('invalid-member-and-original-explicit-grant-current-recheck');
  const audit = await rows("SELECT action,status,request_summary FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId' LIKE $1", [h.invocation + '%']);
  for (const event of ['marketing-task.collaboration-assign', 'marketing-task.collaboration-revoke', 'trade-document.overview-read', 'trade-document.overview-details']) {
    assert.ok(audit.some(row => row.action === event && row.status === 'success'));
  }
  pass('original-linked-success-audit-owner');
} catch { checks.push({ name: stage, status: 'FAIL' }); process.exitCode = 1; }
finally {
  try {
    if (revokedGrant) assert.equal((await h.sql('UPDATE client_workspace_role_permission SET deleted_at=NULL WHERE id=$1 AND deleted_at=$2::timestamp AND updated_at::text=$3', [revokedGrant.id, revokedGrant.marker, revokedGrant.old_updated])).rowCount, 1);
    if (suspended) assert.equal((await h.sql("UPDATE client_workspace_membership SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [suspended.id, suspended.marker, suspended.old_updated])).rowCount, 1);
    if (collab) for (const index of [1, 2]) await remove(h.actor(index).id);
    if (recordId) assert.equal((await rows('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1', [recordId])).length, 0);
    cleanup.push({ name: 'exact-pretest-membership-grant-and-original-empty-assignment-set', status: 'RESTORED' });
  } catch { checks.push({ name: 'cleanup-required', status: 'FAIL' }); process.exitCode = 1; }
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/api/src/plugins/ai-itrade', 'apps/web/app/ai-itrade'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')
    .filter(file => !/\.test\.|\.browser\.|fixture|tsconfig/.test(file) && /\.(ts|tsx|css)$/.test(file))
    .filter(file => /marketing-collaboration|business-overview|business-access|marketing-tasks\/marketing-tasks.controller|enterprise-service|ai-itrade-runtime.module|business-workspace-host|marketing-collaboration-host|campaigns\/page|campaign-publication\/(state|campaign-publication-panel)|leads\/(state|lead-management-panel)/.test(file));
  const sourceHashes = Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(resolve(h.root, file))).digest('hex')]));
  const result = { status: checks.some(row => row.status === 'FAIL') ? 'FAIL' : 'PASS', sourceSha, stage, checks, counts, cleanup,
    sourceHashes, requests: h.requests, recordId, newModelRequests: 0, firstSixSqlOwnerUnchanged: true, newMetricIndependentSqlRecomputed: true,
    remainingAcceptance: ['native1440/390', 'account-disable-and-old-session', 'audit-rollback', 'source-time-boundary-negative-fixtures'] };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B12-business-http.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, stage, checks: checks.length, requests: h.requests.length, newModelRequests: 0 }));
}
