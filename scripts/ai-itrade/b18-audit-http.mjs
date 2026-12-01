// Root-only live SysUser/grant/audit-owner acceptance. No new business/model execution.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB16RootHttp } from './b16-root-http.mjs';
import { stableId } from './enterprise-fixtures/fixtures.mjs';
import { loadTestState } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB16RootHttp(), a = h.fixture.enterprises.a, b = h.fixture.enterprises.b;
const base = '/admin/plugins/ai-itrade/business-audit', checks = [], rows = [], cleanup = [];
let seq = 0, stage = 'ready'; const pass = name => checks.push({ name, status: 'PASS', evidence: 'LIVE_HTTP' });
const kindPermissions = { 'marketing-task': 'marketing', 'trade-document': 'trade', 'marketing-campaign': 'campaign', 'marketing-task-lead': 'lead' };
const native = 'admins.nativeTarget', supervisor = 'admins.baseSupervisor';
async function send(actor, path, expected = 200, name = 'audit_' + (++seq)) {
  const r = await h.http({ actor, name, path });
  assert.ok((Array.isArray(expected) ? expected : [expected]).includes(r.status), name + ': HTTP ' + r.status);
  if (r.status >= 400) { assert.equal(r.envelope.data, null); assert.equal(r.headers['content-disposition'], undefined); }
  return r;
}
const query = (extra = {}) => '?' + new URLSearchParams({ enterpriseId: a.id, ...extra });
const read = async (actor, kind, extra = {}, expected = 200, name) => (await send(actor, base + '/' + kind + query(extra), expected, name)).envelope.data;
async function exactRestore(select, args, change, restore, operation) {
  const initial = (await h.sql(select, args)).rows[0]; assert.ok(initial);
  assert.equal((await change(initial)).rowCount, 1);
  const undo = async () => { assert.equal((await restore(initial)).rowCount, 1); assert.deepEqual((await h.sql(select, args)).rows, [initial]); };
  cleanup.push(undo); await operation(); await undo(); cleanup.pop();
}
async function trigger(condition, mutation, operation) {
  const fn = 'b18_audit_' + randomUUID().replaceAll('-', '');
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $b18$ BEGIN IF ${condition} THEN ${mutation} END IF; RETURN NEW; END; $b18$`);
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`);
  const undo = async () => { await h.sql(`DROP TRIGGER IF EXISTS ${fn} ON public.audit_log`); await h.sql(`DROP FUNCTION IF EXISTS public.${fn}()`); };
  cleanup.push(undo); await operation(); await undo(); cleanup.pop();
}
try {
  await send('anonymous', '/ready');
  const from = '2026-11-24T00:00:00.000Z', to = new Date().toISOString();
  stage = 'four-static-kinds';
  for (const kind of Object.keys(kindPermissions)) {
    const directory = (await send(supervisor, base + '/' + kind + '/enterprises')).envelope.data;
    assert.ok(directory.enterprises.some(e => e.id === a.id));
    const page = await read(supervisor, kind, { from, to, pageSize: '2' });
    assert.ok(page.total > 0 && page.items.length === 2); const item = page.items[0]; rows.push({ kind, ...item });
    assert.equal(item.source.kind, kind); assert.equal(item.source.enterpriseId, a.id); assert.equal(item.actor.identityType, 'unclassified');
    assert.deepEqual(Object.keys(item).sort(), ['id', 'createdAt', 'module', 'action', 'status', 'actor', 'resourceType', 'resourceId', 'correlationId', 'source'].sort());
    const narrowed = await read(supervisor, kind, { from, to, resourceId: item.resourceId, correlationId: item.correlationId });
    const independentlyCounted = (await h.sql(`SELECT count(*)::int n FROM audit_log WHERE module='ai-itrade-business' AND workspace_id=$1
      AND request_summary->>'projectId'=$2 AND request_summary->>'enterpriseId'=$3 AND resource_id=$4
      AND request_summary->>'correlationId'=$5 AND action=$6 AND status=$7
      AND created_at AT TIME ZONE 'UTC'>=$8::timestamptz AND created_at AT TIME ZONE 'UTC'<$9::timestamptz`,
    [a.workspaceId, h.binding.projectId, a.id, item.resourceId, item.correlationId, item.action, item.status, from, to])).rows[0].n;
    assert.equal(narrowed.total, independentlyCounted); assert.ok(narrowed.items.some(x => x.id === item.id));
    const detail = (await send(supervisor, base + '/' + kind + '/' + item.id + query({ from, to, resourceId: item.resourceId, correlationId: item.correlationId }))).envelope.data;
    assert.deepEqual(detail, item);
    await send(supervisor, base + '/' + kind + '/' + item.id + query({ from, to, correlationId: 'wrong_' + randomUUID() }), 404);
    assert.equal((await read(supervisor, kind, { from, to, page: '10000', pageSize: '2' })).items.length, 0);
    const again = await read(supervisor, kind, { from, to, pageSize: '2' }); assert.equal(again.total, page.total);
    const platform = (await send(supervisor, '/admin/logs?module=ai-itrade-business&resourceId=' + item.resourceId + '&page=1&pageSize=50')).envelope.data;
    assert.ok(!platform.items.some(x => x.id === item.id), 'Original platform null-Workspace boundary retained');
  }
  pass('four-kinds-real-paging-exact-object-cid-detail-source-and-independent-sql-filter-count');
  stage = 'bounds-and-refusals';
  const first = rows.find(r => r.kind === 'marketing-campaign'); assert.ok(first);
  const end = new Date(Date.parse(first.createdAt) + 1).toISOString(), start = new Date(Date.parse(first.createdAt) - 1).toISOString();
  const include = await read(native, first.kind, { from: first.createdAt, to: end, correlationId: first.correlationId }); assert.ok(include.items.some(x => x.id === first.id));
  assert.equal((await read(native, first.kind, { from: start, to: first.createdAt, correlationId: first.correlationId })).total, 0);
  await send('anonymous', base + '/marketing-campaign/enterprises', 401);
  await send('clients.author', base + '/marketing-campaign/enterprises', 401);
  await send('admins.outsider', base + '/marketing-campaign/enterprises', 403);
  await read(native, 'marketing-task', {}, 403); await read(native, 'trade-document', {}, 403);
  await read(native, first.kind, { enterpriseId: b.id }, 404);
  await read(native, first.kind, { workspaceId: b.workspaceId }, 400);
  await read(native, first.kind, { from: '2025-01-01T00:00:00.000Z', to }, 400);
  await read(native, first.kind, { correlationId: 'another_enterprise_' + randomUUID() });
  const source = (await send(native, '/admin/plugins/ai-itrade/campaign-leads/campaigns/' + first.source.recordId + query())).envelope.data;
  assert.equal(source.campaign.id, first.source.recordId);
  await send(native, '/plugins/ai-itrade/admin/ledger/marketing/' + first.resourceId + query(), 403);
  pass('time-from-inclusive-to-exclusive-original-platform-boundary-and-source-independent-permission');
  stage = 'separate-permission-revalidation';
  const { owner } = loadTestState(), roleId = stableId(owner.instanceId, 'b18-business-audit-reader');
  for (const code of ['admin.log.read', 'plugin.ai-itrade.business-audit.view']) {
    await exactRestore('SELECT rp.* FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.permission_code=$2', [roleId, code],
      row => h.sql('DELETE FROM sys_role_permission WHERE id=$1', [row.id]),
      row => h.sql('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [row.id, row.role_id, row.permission_id]),
      async () => { await send(native, base + '/marketing-campaign/enterprises', 403); await read(native, 'marketing-campaign', {}, 403); });
  }
  const oldRole = stableId(owner.instanceId, 'b17-admin-campaign-lead-role');
  await exactRestore('SELECT rp.* FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.permission_code=$2',
    [oldRole, 'plugin.ai-itrade.campaign-ledger.view'], row => h.sql('DELETE FROM sys_role_permission WHERE id=$1', [row.id]),
    row => h.sql('INSERT INTO sys_role_permission(id,role_id,permission_id) VALUES($1,$2,$3)', [row.id, row.role_id, row.permission_id]),
    async () => { await read(native, 'marketing-campaign', {}, 403); assert.ok((await read(native, 'marketing-task-lead')).total > 0); });
  pass('original-core-audit-business-audit-and-each-domain-permission-are-independent');
  stage = 'grant-and-account'; const mark = new Date();
  await exactRestore('SELECT id,status,deleted_at FROM admin_workspace_grant WHERE sys_user_id=$1 AND project_id=$2 AND workspace_id=$3 AND namespace=$4',
    [h.fixture.admins.nativeTarget.id, h.binding.projectId, a.workspaceId, 'ai-itrade:test'],
    row => h.sql("UPDATE admin_workspace_grant SET status='suspended',deleted_at=$1 WHERE id=$2 AND status='active' AND deleted_at IS NULL", [mark, row.id]),
    row => h.sql("UPDATE admin_workspace_grant SET status=$1,deleted_at=$2 WHERE id=$3 AND status='suspended' AND deleted_at=$4", [row.status, row.deleted_at, row.id, mark]),
    async () => { assert.equal((await send(native, base + '/marketing-campaign/enterprises')).envelope.data.enterprises.length, 0); await read(native, 'marketing-campaign', {}, 404); });
  await exactRestore('SELECT id,status,updated_at FROM sys_user WHERE id=$1', [h.fixture.admins.nativeTarget.id],
    row => h.sql("UPDATE sys_user SET status='disabled',updated_at=$1 WHERE id=$2 AND status='active' AND updated_at=$3", [mark, row.id, row.updated_at]),
    row => h.sql("UPDATE sys_user SET status=$1,updated_at=$2 WHERE id=$3 AND status='disabled' AND updated_at=$4", [row.status, row.updated_at, row.id, mark]),
    () => read(native, 'marketing-campaign', {}, 401));
  pass('current-explicit-grant-empty-directory-and-original-account-session-recheck');
  stage = 'atomic-failures';
  const cid = h.correlationId('audit_write_failure');
  await trigger(`NEW.module='ai-itrade-admin' AND NEW.status='success' AND NEW.request_summary->>'correlationId'='${cid}'`,
    "RAISE EXCEPTION 'B18 synthetic audit failure';", () => read(native, 'marketing-campaign', {}, 503, 'audit_write_failure'));
  const revokeCid = h.correlationId('revoke_during_audit'), code = 'plugin.ai-itrade.business-audit.view';
  const link = (await h.sql('SELECT rp.id FROM sys_role_permission rp JOIN sys_permission p ON p.id=rp.permission_id WHERE rp.role_id=$1 AND p.permission_code=$2', [roleId, code])).rows[0]; assert.ok(link);
  await trigger(`NEW.module='ai-itrade-admin' AND NEW.status='success' AND NEW.request_summary->>'correlationId'='${revokeCid}'`,
    `DELETE FROM sys_role_permission WHERE id='${link.id}';`, () => read(native, 'marketing-campaign', {}, 403, 'revoke_during_audit'));
  assert.equal((await h.sql('SELECT id FROM sys_role_permission WHERE id=$1', [link.id])).rowCount, 1, 'Original transaction rolls permission fault back');
  pass('success-audit-failure-and-audit-time-revocation-return-no-projection-and-rollback');
  const final = await read(native, 'marketing-campaign', { from, to, resourceId: first.resourceId, correlationId: first.correlationId });
  assert.ok(final.items.some(x => x.id === first.id));
  const result = { status: 'PASS', checks, rows, requests: h.calls, newModelRequests: 0, temporaryStatesExactlyRestored: true, temporaryFaultsRemoved: true };
  writeFileSync(resolve(h.binding.repository, '.artifacts/itrade-test/B18-audit-http.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.calls.length, newModelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.binding.repository, '.artifacts/itrade-test/B18-audit-http-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, rows, requests: h.calls }, null, 2));
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
} finally { for (const undo of cleanup.reverse()) await undo(); }
