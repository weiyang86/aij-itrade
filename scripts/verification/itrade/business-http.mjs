// Real module acceptance. Every request/write is fenced by this project's isolated test target.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';
import { enterpriseAccountsPath } from '../../ai-itrade/enterprise-fixtures/main.mjs';
import { buildFixture } from '../../ai-itrade/enterprise-fixtures/fixtures.mjs';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), base = readSyntheticCredentials();
const extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8')), fixture = buildFixture(base, extra);
const accounts = [...base.clients.slice(0, 3), ...extra.clients], [a, b] = fixture.enterprises;
const run = 'b6-' + randomUUID(), checks = [], cookies = [], records = [];
const path = '/client/plugins/ai-itrade/marketing-tasks';
const draft = (enterpriseId, product) => ({ enterpriseId, product, markets: ['东南亚'], countries: ['越南'], languages: ['中文', '英语'], goal: '获取潜在客户询盘' });
const headers = i => ({ cookie: cookies[i] });
const selection = enterpriseId => '?enterpriseId=' + encodeURIComponent(enterpriseId);
async function request(name, target, expected, options = {}) {
  await withTestDatabase(async () => {});
  const correlationId = run + '-' + name;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + target, { ...options,
    headers: { Origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(20000) });
  const body = await response.json();
  const accepted = Array.isArray(expected) ? expected : [expected];
  checks.push({ name, path: target, expected, actual: response.status, correlationId, pass: accepted.includes(response.status) });
  assert.ok(accepted.includes(response.status), name + ': expected ' + expected + ', actual ' + response.status);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  if (target.startsWith(path)) assert.match(response.headers.get('cache-control'), /private.*no-store/);
  if (response.status >= 400) { assert.equal(body.data, null); assert.equal(body.error.correlationId, correlationId); }
  return { data: body.data, response, body };
}
async function login(i, label = String(i)) {
  const account = accounts[i];
  const result = await request('login-' + label, '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
  const cookie = result.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie); cookies[i] = cookie;
}
async function create(i, company, product) {
  const result = await request('create-' + i + '-' + records.length, path, 201, { method: 'POST', headers: headers(i), body: JSON.stringify({ enterpriseId: company.id, draft: draft(company.id, product), step: 1 }) });
  const task = result.data;
  assert.equal(task.revision, 1); assert.equal(task.enterpriseId, company.id); assert.equal(task.ownerMemberId, accounts[i].id); assert.equal(task.synthetic, true);
  records.push(task); return task;
}
const detail = (task, company = a) => path + '/' + task.id + selection(company.id);
const patch = (i, task, product, revision, expected = 200, name = 'update-' + randomUUID()) => request(name, path + '/' + task.id, expected, {
  method: 'PATCH', headers: headers(i), body: JSON.stringify({ enterpriseId: task.enterpriseId, expectedRevision: revision, draft: draft(task.enterpriseId, product), step: 2 }),
});
async function mutation(sql, params, restoreSql, restoreParams, operation) {
  await withTestDatabase(db => db.query(sql, params));
  try { return await operation(); } finally { await withTestDatabase(db => db.query(restoreSql, restoreParams)); }
}
const artifact = resolve(root, '.artifacts/itrade-test/B6-marketing-http.json');
try {
  await request('anonymous-list', path + selection(a.id), 401);
  await request('anonymous-create', path, 401, { method: 'POST', body: JSON.stringify({ enterpriseId: a.id, draft: draft(a.id, '匿名拒绝'), step: 1 }) });
  for (let i = 0; i < accounts.length; i++) await login(i);
  const tasks = [];
  for (let i = 0; i < accounts.length; i++) tasks.push(await create(i, i < 3 ? a : b, 'B6纯合成任务-' + run.slice(-8) + '-' + i));
  const op = tasks[1], own = tasks[2];
  for (let i = 0; i < accounts.length; i++) {
    const company = i < 3 ? a : b;
    const page = (await request('list-' + i, path + selection(company.id), 200, { headers: headers(i) })).data;
    assert.ok(page.items.some(row => row.id === tasks[i].id));
    assert.ok(page.items.every(row => row.enterpriseId === company.id));
    if (i % 3 === 2) assert.ok(!page.items.some(row => row.id === tasks[i - 1].id));
    const restored = (await request('detail-' + i, detail(tasks[i], company), 200, { headers: headers(i) })).data;
    assert.deepEqual(restored.draft, tasks[i].draft);
    if (i !== 0) await request('cross-enterprise-list-' + i, path + selection(i < 3 ? b.id : a.id), 403, { headers: headers(i) });
  }
  await request('admin-explicit-enterprise-b', detail(tasks[4], b), 200, { headers: headers(0) });
  await request('cross-enterprise-record', detail(tasks[4]), 403, { headers: headers(0) });
  await request('forged-enterprise-id', path + selection('forged-enterprise'), 403, { headers: headers(0) });
  await request('workspace-cannot-be-enterprise', path + selection(a.workspaceId), 403, { headers: headers(0) });
  await request('cross-user-read', detail(op), 403, { headers: headers(2) });
  await patch(2, op, '跨用户拒绝', 1, 403, 'cross-user-update');
  await request('normal-user-export-not-granted', path + '/' + own.id + '/export' + selection(a.id), 403, { headers: headers(2) });
  await patch(2, own, '本人真实修改', 1, 200, 'normal-user-own-update');
  const updated = (await patch(1, op, '运营真实修改', 1, 200, 'operator-update')).data; assert.equal(updated.revision, 2);
  const conflict = await patch(1, op, '旧版本不得覆盖', 1, 409, 'revision-conflict'); assert.equal(conflict.body.error.code, 'VERSION_CONFLICT');
  const history = (await request('versions', path + '/' + op.id + '/versions' + selection(a.id), 200, { headers: headers(1) })).data;
  assert.deepEqual(history.map(row => row.revision), [2, 1]); assert.deepEqual(history[1].draft, op.draft);
  const exported = (await request('actual-export', path + '/' + op.id + '/export' + selection(a.id), 200, { headers: headers(1) })).data;
  assert.equal(exported.format, 'ai-itrade-marketing-task/v1'); assert.equal(exported.task.revision, 2);
  await request('origin-write-rejected', path, 403, { method: 'POST', headers: { ...headers(1), Origin: 'http://untrusted.invalid' }, body: JSON.stringify({ enterpriseId: a.id, draft: draft(a.id, '异源拒绝'), step: 1 }) });
  await request('forged-owner-rejected', path, 400, { method: 'POST', headers: headers(1), body: JSON.stringify({ enterpriseId: a.id, ownerMemberId: accounts[0].id, draft: draft(a.id, 'owner伪造拒绝'), step: 1 }) });
  await request('draft-enterprise-mismatch', path, 400, { method: 'POST', headers: headers(1), body: JSON.stringify({ enterpriseId: a.id, draft: draft(b.id, '企业伪造拒绝'), step: 1 }) });
  await withTestDatabase(db => db.query('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', [base.projectId, a.id, op.id, accounts[2].id]));
  try {
    await request('assigned-user-read', detail(op), 200, { headers: headers(2) });
    assert.ok((await request('assigned-user-list', path + selection(a.id), 200, { headers: headers(2) })).data.items.some(row => row.id === op.id));
    await patch(2, op, '明确分派用户修改', 2, 200, 'assigned-user-update');
  } finally { await withTestDatabase(db => db.query('DELETE FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [op.id, accounts[2].id])); }
  await request('assignment-revoked-rechecked', detail(op), 403, { headers: headers(2) });
  await mutation("UPDATE client_workspace_membership SET status='disabled' WHERE member_id=$1 AND workspace_id=$2", [accounts[1].id, a.workspaceId],
    "UPDATE client_workspace_membership SET status='active' WHERE member_id=$1 AND workspace_id=$2", [accounts[1].id, a.workspaceId],
    () => request('membership-disabled', detail(op), 403, { headers: headers(1) }));
  await mutation("UPDATE member_user SET status='disabled' WHERE id=$1", [accounts[1].id], "UPDATE member_user SET status='active' WHERE id=$1", [accounts[1].id],
    () => patch(1, op, '停用不得写入', 3, 401, 'disabled-account-write'));
  const originalEmail = await withTestDatabase(async db => (await db.query('SELECT email_verified_at FROM member_user WHERE id=$1', [accounts[1].id])).rows[0].email_verified_at);
  await mutation('UPDATE member_user SET email_verified_at=NULL WHERE id=$1', [accounts[1].id], 'UPDATE member_user SET email_verified_at=$1 WHERE id=$2', [originalEmail, accounts[1].id],
    () => patch(1, op, '邮箱前置失效', 3, 403, 'verified-email-required'));
  const role = fixture.roles.find(row => row.workspaceId === a.workspaceId && row.code === 'ai-itrade-operator');
  const grant = await withTestDatabase(async db => (await db.query("SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code='plugin.ai-itrade.enterprise.operate'", [role.id])).rows[0]);
  assert.ok(grant); assert.equal(grant.deleted_at, null);
  await mutation('UPDATE client_workspace_role_permission SET deleted_at=now() WHERE id=$1', [grant.id], 'UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2', [grant.deleted_at, grant.id], async () => {
    await patch(1, op, '撤权不得写入', 3, 403, 'operate-grant-revoked');
    await request('view-remains-after-operate-revocation', detail(op), 200, { headers: headers(1) });
  });
  // Actual row-lock race: revoke is uncommitted when the request starts; request must recheck after lock wait.
  try {
    await withTestDatabase(async db => {
      await db.query('BEGIN');
      await db.query('UPDATE client_workspace_role_permission SET deleted_at=now() WHERE id=$1', [grant.id]);
      const pending = patch(1, op, '锁等待后撤权拒绝', 3, 403, 'concurrent-revoke-rechecked');
      await new Promise(done => setTimeout(done, 200));
      await db.query('COMMIT'); await pending;
    });
  } finally { await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2', [grant.deleted_at, grant.id])); }
  const pair = await Promise.all([patch(1, op, '并发版本A', 3, [200, 409], 'concurrent-update-a'), patch(1, op, '并发版本B', 3, [200, 409], 'concurrent-update-b')]);
  assert.deepEqual(pair.map(row => row.response.status).sort(), [200, 409]);
  await request('logout', '/client/auth/logout', 200, { method: 'POST', headers: headers(1) });
  await request('old-session-revoked', detail(op), 401, { headers: headers(1) });
  await login(1, 'relogin');
  const recovered = (await request('relogin-restores-saved-task', detail(op), 200, { headers: headers(1) })).data; assert.equal(recovered.revision, 4);
  await withTestDatabase(async db => {
    const { rows } = await db.query("SELECT action,status,user_id,workspace_id,request_summary FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId' LIKE $1", [run + '%']);
    for (const action of ['create', 'list', 'read', 'update', 'versions', 'export']) assert.ok(rows.some(row => row.action === 'marketing-task.' + action && row.status === 'success'), 'Missing success audit ' + action);
    assert.ok(rows.some(row => row.status === 'failed'));
    for (const row of rows) assert.ok(Object.keys(row.request_summary).every(key => ['correlationId', 'enterpriseId', 'projectId'].includes(key)));
    const versions = (await db.query('SELECT revision FROM ai_itrade_marketing_task_version WHERE record_id=$1 ORDER BY revision', [op.id])).rows;
    assert.deepEqual(versions.map(row => row.revision), [1, 2, 3, 4]);
    checks.push({ name: 'real-pg-original-audit-owner-and-immutable-versions', pass: true, auditRows: rows.length });
  });
  // Negative-only fault injection scoped to this run. No authentication or business success is manufactured.
  await withTestDatabase(async db => {
    await db.query("CREATE FUNCTION ai_itrade_b6_audit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module='ai-itrade-business' AND NEW.request_summary->>'correlationId' LIKE '" + run + "-audit-fault%' THEN RAISE EXCEPTION 'synthetic audit unavailable'; END IF; RETURN NEW; END $$");
    await db.query('CREATE TRIGGER ai_itrade_b6_audit_fault BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ai_itrade_b6_audit_fault()');
  });
  try {
    await request('audit-fault-create', path, 503, { method: 'POST', headers: headers(1), body: JSON.stringify({ enterpriseId: a.id, draft: draft(a.id, run + '-rollback'), step: 1 }) });
    await request('audit-fault-export', path + '/' + op.id + '/export' + selection(a.id), 503, { headers: headers(1) });
    await withTestDatabase(async db => { assert.equal((await db.query('SELECT count(*)::int AS n FROM ai_itrade_scoped_record WHERE title=$1', [run + '-rollback'])).rows[0].n, 0); });
    checks.push({ name: 'audit-fault-rolls-back-business-and-withholds-export', pass: true });
  } finally { await withTestDatabase(async db => { await db.query('DROP TRIGGER IF EXISTS ai_itrade_b6_audit_fault ON audit_log'); await db.query('DROP FUNCTION IF EXISTS ai_itrade_b6_audit_fault()'); }); }
  mkdirSync(resolve(root, '.artifacts/itrade-test'), { recursive: true });
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  writeFileSync(artifact, JSON.stringify({ status: 'PASS', sourceSha, run, actualLayer: 'real PostgreSQL + email sessions + marketing module HTTP', checks }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, sourceSha, artifact, records: records.map(row => ({ id: row.id, enterpriseId: row.enterpriseId })) }));
} catch (error) {
  mkdirSync(resolve(root, '.artifacts/itrade-test'), { recursive: true });
  writeFileSync(artifact, JSON.stringify({ status: 'FAIL', run, checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message })); process.exitCode = 1;
}
