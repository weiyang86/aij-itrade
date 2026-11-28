import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';
import { enterpriseAccountsPath } from '../../ai-itrade/enterprise-fixtures/main.mjs';
import { buildFixture } from '../../ai-itrade/enterprise-fixtures/fixtures.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), base = readSyntheticCredentials();
const fixture = buildFixture(base, JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'))), [a, b] = fixture.enterprises;
const run = 'b7-ledger-' + randomUUID(), checks = [], scoped = [], tokens = new Map(), api = '/plugins/ai-itrade/admin/ledger';
const task = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B7-marketing-generation-http.json'), 'utf8')).generated.find(x => x.member === 0);
const trade = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B7-trade-reports-http.json'), 'utf8')).documents[0];
const path = (kind, id = '', enterprise = a) => `${api}/${kind}${id ? '/' + id : ''}?enterpriseId=${enterprise.id}&pageSize=20`;
const auth = index => ({ authorization: 'Bearer ' + tokens.get(index) });
async function request(name, path, expected, options = {}) {
  await withTestDatabase(async () => {}); const correlationId = run + '-' + checks.length;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options, headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(20000), redirect: 'error' });
  const body = await response.json(); assert.equal(response.status, expected, name + ': ' + response.status); assert.equal(response.headers.get('x-correlation-id'), correlationId);
  if (expected >= 400) assert.ok(body.data == null, 'Rejected body leaks data');
  checks.push({ name, expected, actual: response.status, correlationId }); if (path.startsWith(api)) scoped.push(correlationId);
  return body.data;
}
async function login(index) { const account = base.admins[index]; tokens.set(index, (await request('login-' + index, '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username: account.username, password: account.password }) })).accessToken); }
async function modify(table, id, column, value, operation) {
  assert.ok(['admin_workspace_grant', 'sys_permission', 'sys_user', 'ai_itrade_scoped_record', 'client_workspace'].includes(table)); assert.equal(column, 'status');
  const before = await withTestDatabase(async db => (await db.query(`SELECT ${column} FROM ${table} WHERE id=$1`, [id])).rows[0]); assert.ok(before);
  const write = data => withTestDatabase(async db => { await db.query(`UPDATE ${table} SET ${column}=$2 WHERE id=$1`, [id, data]); });
  try { await write(value); await operation(); } finally { await write(before[column]); }
}
try {
  await request('anonymous-ledger', path('marketing'), 401);
  for (const index of [0, 1, 2]) await login(index);
  for (const kind of ['marketing', 'trade']) {
    const directory = await request(kind + '-directory', `${api}/${kind}/enterprises`, 200, { headers: auth(0) }); assert.deepEqual(directory.enterprises.map(x => x.id), [a.id]);
    const list = await request(kind + '-list-real-a', path(kind), 200, { headers: auth(0) }); assert.ok(list.total > 0); assert.ok(list.items.every(x => x.enterpriseId === a.id && x.synthetic === true));
    assert.ok(list.items.some(x => x.ownerMemberId !== base.admins[0].id), 'Admin cannot be mistaken for ClientMember ownership');
    const foreign = await request(kind + '-list-real-b', path(kind, '', b), 200, { headers: auth(1) }); assert.ok(foreign.total > 0); assert.ok(foreign.items.every(x => x.enterpriseId === b.id));
    await request(kind + '-superadmin-cross-enterprise', path(kind, '', b), 404, { headers: auth(0) });
    await request(kind + '-operator-cross-enterprise', path(kind), 404, { headers: auth(1) });
    await request(kind + '-no-functional-permission', path(kind), 403, { headers: auth(2) });
    await request(kind + '-forged-enterprise', path(kind, '', { id: 'forged-enterprise' }), 404, { headers: auth(0) });
    await request(kind + '-unknown-workspace-field', path(kind) + '&workspaceId=' + b.workspaceId, 400, { headers: auth(0) });
    await request(kind + '-forged-permission-field', path(kind) + '&permission=all', 400, { headers: auth(0) });
    await request(kind + '-invalid-pagination', path(kind) + '&pageSize=100000', 400, { headers: auth(0) });
  }
  const marketing = await request('marketing-source-and-real-model-history', path('marketing', task.taskId), 200, { headers: auth(0) });
  assert.equal(marketing.record.id, task.taskId);
  assert.ok(marketing.history.items.some(x => x.type === 'source-version'));
  assert.ok(marketing.history.items.some(x => x.type === 'generation' && x.body.runId === task.runId));
  assert.ok(marketing.history.items.some(x => x.type === 'result-version' && x.revision === 2 && x.body.text.length > 20));
  const document = await request('trade-saved-manual-and-report-history', path('trade', trade.id), 200, { headers: auth(0) });
  assert.ok(document.history.items.some(x => x.type === 'source-version'));
  assert.ok(document.history.items.some(x => x.type === 'report' && x.body.format === 'json' && !('snapshot' in x.body)));
  for (const [kind, id] of [['marketing', task.taskId], ['trade', trade.id]]) {
    const audit = await request(kind + '-linked-original-audit', path(kind, id + '/audit'), 200, { headers: auth(0) }); assert.ok(audit.total > 0);
    assert.ok(audit.items.every(x => x.correlationId && Object.keys(x).every(key => ['id', 'correlationId', 'action', 'status', 'actorId', 'createdAt'].includes(key))));
    const stored = await withTestDatabase(async db => (await db.query("SELECT id,extract(epoch FROM created_at AT TIME ZONE 'UTC')*1000 AS ms FROM audit_log WHERE id=ANY($1::text[])", [audit.items.map(x => x.id)])).rows);
    for (const item of audit.items) assert.equal(Date.parse(item.createdAt), Number(stored.find(x => x.id === item.id)?.ms), 'Audit timestamp must retain the original UTC instant through JSON aggregation');
    await request(kind + '-record-cross-enterprise', path(kind, id, b), 404, { headers: auth(1) });
    await request(kind + '-audit-cross-enterprise', path(kind, id + '/audit', b), 404, { headers: auth(1) });
    await request(kind + '-forged-record', path(kind, 'forged-record'), 404, { headers: auth(0) });
  }
  await request('record-kind-binding', path('marketing', trade.id), 404, { headers: auth(0) });
  await request('audit-kind-binding', path('marketing', trade.id + '/audit'), 404, { headers: auth(0) });
  const grant = await withTestDatabase(async db => (await db.query('SELECT id FROM admin_workspace_grant WHERE project_id=$1 AND sys_user_id=$2 AND workspace_id=$3', [base.projectId, base.admins[0].id, a.workspaceId])).rows[0]);
  await modify('admin_workspace_grant', grant.id, 'status', 'suspended', async () => {
    await request('grant-revoked-list', path('marketing'), 404, { headers: auth(0) });
    await request('grant-revoked-detail', path('marketing', task.taskId), 404, { headers: auth(0) });
    await request('grant-revoked-audit', path('marketing', task.taskId + '/audit'), 404, { headers: auth(0) });
  });
  await modify('sys_user', base.admins[0].id, 'status', 'disabled', () => request('disabled-account-old-session', path('marketing', task.taskId), 401, { headers: auth(0) }));
  await modify('ai_itrade_scoped_record', task.taskId, 'status', 'inactive', () => request('inactive-record-detail', path('marketing', task.taskId), 404, { headers: auth(0) }));
  const permission = await withTestDatabase(async db => (await db.query("SELECT id FROM sys_permission WHERE permission_code='plugin.ai-itrade.marketing-ledger.view'")).rows[0]);
  await modify('sys_permission', permission.id, 'status', 'disabled', () => request('revoked-functional-permission', path('marketing', task.taskId), 403, { headers: auth(0) }));
  // Real original Admin lock: an already waiting read cannot observe a pre-revocation grant.
  let queued, queuedError;
  try {
    await withTestDatabase(async db => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))");
        queued = request('waiting-read-after-committed-revocation', path('marketing', task.taskId), 404, { headers: auth(0) }).catch(error => { queuedError = error; });
        let waiting = false;
        for (let i = 0; i < 40 && !waiting; i++) {
          await new Promise(done => setTimeout(done, 50));
          waiting = (await db.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%aij-admin-users-write%'")).rows[0].n > 0;
        }
        assert.equal(waiting, true, 'Read must actually wait on original Admin lock');
        await db.query("UPDATE admin_workspace_grant SET status='suspended' WHERE id=$1", [grant.id]); await db.query('COMMIT');
        checks.push({ name: 'real-original-admin-lock-revocation-order', pass: true });
      } catch (error) { await db.query('ROLLBACK'); throw error; }
    });
    await queued; if (queuedError) throw queuedError;
  } finally { await withTestDatabase(db => db.query("UPDATE admin_workspace_grant SET status='active' WHERE id=$1 AND status='suspended'", [grant.id])); }
  const suffix = randomUUID().replaceAll('-', ''), fault = 'b7_ledger_audit_' + suffix;
  await withTestDatabase(async db => { await db.query(`CREATE FUNCTION ${fault}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module='ai-itrade-admin' AND NEW.status='success' AND NEW.request_summary->>'correlationId' LIKE '${run}%' THEN RAISE EXCEPTION 'synthetic audit fault'; END IF; RETURN NEW; END $$`); await db.query(`CREATE TRIGGER ${fault} BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ${fault}()`); });
  try { await request('audit-fault-no-record-data', path('marketing', task.taskId), 503, { headers: auth(0) }); }
  finally { await withTestDatabase(async db => { await db.query(`DROP TRIGGER ${fault} ON audit_log`); await db.query(`DROP FUNCTION ${fault}()`); }); }
  await request('actual-logout', '/auth/logout', 200, { method: 'POST', headers: auth(0) });
  await request('old-session-cannot-read-module', path('marketing', task.taskId), 401, { headers: auth(0) }); await login(0);
  await request('real-relogin-history-restored', path('marketing', task.taskId), 200, { headers: auth(0) });
  const audits = await withTestDatabase(async db => (await db.query("SELECT request_summary->>'correlationId' AS cid,count(*)::int AS count FROM audit_log WHERE module='ai-itrade-admin' AND request_summary->>'correlationId'=ANY($1::text[]) GROUP BY 1", [scoped])).rows);
  for (const cid of scoped) assert.equal(audits.find(x => x.cid === cid)?.count, 1, 'Exactly one original Admin business audit');
  checks.push({ name: 'all-record-module-cids-original-audit-unique', pass: true, requests: scoped.length });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-admin-ledger-http.json'), JSON.stringify({ status: 'PASS', run, checks, records: { marketing: task.taskId, trade: trade.id }, layer: 'real protected Admin business API + PostgreSQL + original records/grants/session/audit', modelCalls: 0 }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, scopedRequests: scoped.length }));
} catch (error) {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B7-admin-ledger-http.json'), JSON.stringify({ status: 'FAIL', run, checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message })); process.exitCode = 1;
}
