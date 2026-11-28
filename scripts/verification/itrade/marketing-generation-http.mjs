// Coordinator-only live acceptance. Uses real AIJ sessions, business persistence and model owner.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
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
const run = 'b7-generation-' + randomUUID(), checks = [], sessions = new Map(), generated = [];
const artifact = resolve(root, '.artifacts/itrade-test/B7-marketing-generation-http.json');
const tasks = '/client/plugins/ai-itrade/marketing-tasks', generations = '/client/plugins/ai-itrade/marketing-generation';
const query = enterpriseId => '?enterpriseId=' + encodeURIComponent(enterpriseId);
const headers = member => ({ cookie: sessions.get(member) });
const draft = (company, product) => ({ enterpriseId: company.id, product, markets: ['东南亚'], countries: ['越南'], languages: ['英语', '中文'], goal: '获取潜在客户询盘' });
const outputHash = value => createHash('sha256').update(value).digest('hex');
async function request(name, path, expected, options = {}) {
  await withTestDatabase(async () => {});
  const correlationId = run + '-' + checks.length + '-' + name;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...options.headers } });
  const body = await response.json();
  checks.push({ name, path, expected, actual: response.status, correlationId });
  assert.equal(response.status, expected, name + ': expected ' + expected + ', actual ' + response.status);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  if (response.status >= 400) assert.equal(body.data, null, 'Rejected response cannot expose a business result');
  return { data: body.data, response, body };
}
async function login(member, label = String(member)) {
  const account = accounts[member];
  const result = await request('login-' + label, '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
  const cookie = result.response.headers.getSetCookie().find(value => value.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
  assert.ok(cookie); sessions.set(member, cookie);
}
async function create(member, company, label) {
  return (await request('create-' + label, tasks, 201, { method: 'POST', headers: headers(member),
    body: JSON.stringify({ enterpriseId: company.id, draft: draft(company, 'B7 synthetic valve ' + label + ' ' + run.slice(-8)), step: 1 }) })).data;
}
async function generate(member, company, task, label) {
  const requestKey = 'b7_' + randomUUID().replaceAll('-', '');
  const body = { enterpriseId: company.id, expectedSourceRevision: task.revision, requestKey, language: '英语' };
  let result = (await request('submit-' + label, generations + '/' + task.id, 201, { method: 'POST', headers: headers(member), body: JSON.stringify(body) })).data;
  const generationId = result.generation.id, path = generations + '/' + task.id + '/requests/' + generationId;
  for (let attempt = 0; ['queued', 'running'].includes(result.generation.status) && attempt < 60; attempt++) {
    await new Promise(done => setTimeout(done, 1000));
    result = (await request('refresh-' + label, path + '/refresh', 201, { method: 'POST', headers: headers(member), body: JSON.stringify({ enterpriseId: company.id }) })).data;
  }
  assert.equal(result.generation.status, 'succeeded', 'Real model did not succeed: ' + label);
  assert.equal(result.versions.length, 1); assert.equal(result.versions[0].origin, 'generated');
  assert.ok(result.versions[0].text.length > 20);
  const replay = (await request('same-key-' + label, generations + '/' + task.id, 201, { method: 'POST', headers: headers(member), body: JSON.stringify(body) })).data;
  assert.equal(replay.generation.id, generationId); assert.equal(replay.generation.runId, result.generation.runId);
  const conflict = { ...body, language: '中文' };
  await request('same-key-input-conflict-' + label, generations + '/' + task.id, 409, { method: 'POST', headers: headers(member), body: JSON.stringify(conflict) });
  const item = { member, enterpriseId: company.id, taskId: task.id, generationId, runId: result.generation.runId, requestKey,
    initialTextSha256: outputHash(result.versions[0].text) };
  generated.push(item);
  return { ...item, path, result };
}
async function withRestoredRow(selectSql, parameters, change, operation) {
  const before = await withTestDatabase(async db => (await db.query(selectSql, parameters)).rows[0]);
  assert.ok(before);
  try { await withTestDatabase(db => change(db, before, false)); await operation(); }
  finally { await withTestDatabase(db => change(db, before, true)); }
}
try {
  await request('anonymous-list', generations + '/not-a-record' + query(a.id), 401);
  for (const member of [0, 1, 2, 5]) await login(member);
  const task = await create(0, a, 'admin-A'), operator = await create(1, a, 'operator-A'), own = await create(2, a, 'user-A'), foreign = await create(0, b, 'admin-B');
  await request('cross-enterprise', generations + '/' + task.id + query(a.id), 403, { headers: headers(5) });
  await request('cross-user', generations + '/' + operator.id + query(a.id), 403, { headers: headers(2) });
  await request('forged-enterprise', generations + '/' + task.id + query('forged-enterprise'), 403, { headers: headers(0) });
  await request('forged-record', generations + '/forged-record' + query(a.id), 403, { headers: headers(0) });
  await request('forged-authority', generations + '/' + task.id, 400, { method: 'POST', headers: headers(0), body: JSON.stringify({ enterpriseId: a.id, expectedSourceRevision: 1, requestKey: 'forged-request-key-0001', language: '英语', runId: 'forged' }) });
  await request('source-revision-conflict', generations + '/' + task.id, 409, { method: 'POST', headers: headers(0), body: JSON.stringify({ enterpriseId: a.id, expectedSourceRevision: 999, requestKey: 'stale-request-key-0001', language: '英语' }) });
  const first = await generate(0, a, task, 'admin-A');
  const expectedText = first.result.versions[0].text + '\nHuman review confirmed for synthetic test only.';
  const edited = (await request('save-review', first.path + '/result', 200, { method: 'PATCH', headers: headers(0), body: JSON.stringify({ enterpriseId: a.id, expectedResultRevision: 1, text: expectedText }) })).data;
  assert.deepEqual(edited.versions.map(value => value.revision), [2, 1]);
  assert.equal(outputHash(edited.versions[1].text), first.initialTextSha256);
  await request('stale-result-revision', first.path + '/result', 409, { method: 'PATCH', headers: headers(0), body: JSON.stringify({ enterpriseId: a.id, expectedResultRevision: 1, text: 'Stale save must fail' }) });
  const exported = await request('export-selected-version', first.path + '/versions/2/export' + query(a.id), 200, { headers: headers(0) });
  assert.equal(exported.data.version.revision, 2); assert.equal(exported.data.version.text, expectedText);
  assert.match(exported.response.headers.get('content-disposition'), /attachment/);
  const workspaceHeaders = { ...headers(0), 'x-aij-workspace-id': a.workspaceId };
  await request('private-run-legacy-read-denied', '/client/ai/runs/' + first.runId, 404, { headers: workspaceHeaders });
  const agents = (await request('private-agent-not-published', '/client/ai/agents', 200, { headers: workspaceHeaders })).data;
  assert.ok(!agents.some(agent => agent.code === 'itrade-marketing-copy-v1'));
  await request('generic-live-submit-disabled', '/client/ai/agents/itrade-marketing-copy-v1/runs', 503, { method: 'POST', headers: workspaceHeaders, body: JSON.stringify({ idempotencyKey: 'blocked-public-key', input: {} }) });
  await request('operator-enterprise-result-read', first.path + query(a.id), 200, { headers: headers(1) });
  await request('user-unassigned-result-denied', first.path + query(a.id), 403, { headers: headers(2) });
  await withTestDatabase(db => db.query('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', [base.projectId, a.id, task.id, accounts[2].id]));
  try {
    const assigned = (await request('explicit-assignment-read', first.path + query(a.id), 200, { headers: headers(2) })).data;
    assert.equal(assigned.versions[0].text, expectedText);
    await request('assigned-user-no-export', first.path + '/versions/2/export' + query(a.id), 403, { headers: headers(2) });
  } finally { await withTestDatabase(db => db.query('DELETE FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [task.id, accounts[2].id])); }
  await request('assignment-withdrawn-denied', first.path + query(a.id), 403, { headers: headers(2) });
  const userResult = await generate(2, a, own, 'user-A');
  await request('user-own-export-denied', userResult.path + '/versions/1/export' + query(a.id), 403, { headers: headers(2) });
  await generate(0, b, foreign, 'admin-B');
  await withRestoredRow('SELECT id,status,disabled_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2', [accounts[0].id, a.workspaceId],
    (db, before, restore) => db.query('UPDATE client_workspace_membership SET status=$1,disabled_at=$2 WHERE id=$3', [restore ? before.status : 'disabled', restore ? before.disabled_at : new Date(), before.id]),
    () => request('inactive-membership-denied', first.path + query(a.id), 403, { headers: headers(0) }));
  const role = fixture.roles.find(row => row.workspaceId === a.workspaceId && row.code === 'ai-itrade-admin');
  await withRestoredRow('SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code=$2', [role.id, 'plugin.ai-itrade.enterprise.operate'],
    (db, before, restore) => db.query('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2', [restore ? before.deleted_at : new Date(), before.id]),
    () => request('operate-revoked-recheck', first.path + '/result', 403, { method: 'PATCH', headers: headers(0), body: JSON.stringify({ enterpriseId: a.id, expectedResultRevision: 2, text: 'Must not save after revocation' }) }));
  const oldCookie = sessions.get(0);
  await request('logout', '/client/auth/logout', 200, { method: 'POST', headers: headers(0) });
  await request('old-session-denied', first.path + query(a.id), 401, { headers: { cookie: oldCookie } });
  await login(0, 'relogin');
  const recovered = (await request('relogin-restores-result-history', first.path + query(a.id), 200, { headers: headers(0) })).data;
  assert.equal(recovered.versions[0].text, expectedText); assert.deepEqual(recovered.versions.map(value => value.revision), [2, 1]);
  await withTestDatabase(async db => {
    const functionName = 'ai_itrade_b7_generation_audit_fault';
    assert.equal((await db.query('SELECT 1 FROM pg_proc WHERE proname=$1', [functionName])).rowCount, 0);
    await db.query("CREATE FUNCTION ai_itrade_b7_generation_audit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module='ai-itrade-business' AND NEW.status='success' AND NEW.request_summary->>'correlationId' LIKE '" + run + "-%-audit-fault%' THEN RAISE EXCEPTION 'synthetic audit unavailable'; END IF; RETURN NEW; END $$");
    await db.query('CREATE TRIGGER ai_itrade_b7_generation_audit_fault BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ai_itrade_b7_generation_audit_fault()');
  });
  try {
    await request('audit-fault-save', first.path + '/result', 503, { method: 'PATCH', headers: headers(0), body: JSON.stringify({ enterpriseId: a.id, expectedResultRevision: 2, text: 'Audit rollback must prevent this version' }) });
    await request('audit-fault-export', first.path + '/versions/2/export' + query(a.id), 503, { headers: headers(0) });
    const unchanged = (await request('audit-rollback-readback', first.path + query(a.id), 200, { headers: headers(0) })).data;
    assert.equal(unchanged.generation.resultRevision, 2); assert.equal(unchanged.versions[0].text, expectedText);
  } finally { await withTestDatabase(async db => { await db.query('DROP TRIGGER ai_itrade_b7_generation_audit_fault ON audit_log'); await db.query('DROP FUNCTION ai_itrade_b7_generation_audit_fault()'); }); }
  const modelEvidence = await withTestDatabase(async db => {
    const { rows } = await db.query(`SELECT r.id AS "runId",r.status,r.agent_code AS "agentCode",r.attempted_at AS "attemptedAt",t.id AS "traceId",t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",t.cost_source AS "costSource",t.cost_amount_nanos::text AS "providerReportedCostNanos",t.cost_currency AS "providerReportedCurrency",EXTRACT(epoch FROM(t.completed_at-t.started_at))*1000 AS "durationMs",q.charged_nanos::text AS "internalConservativeChargeNanos" FROM ai_agent_run r JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.project_id=r.project_id JOIN ai_evaluation_budget_reservation q ON q.id=r.id WHERE r.id=ANY($1::text[])`, [generated.map(item => item.runId)]);
    assert.equal(rows.length, 3);
    for (const row of rows) { assert.equal(row.status, 'succeeded'); assert.ok(row.promptTokens > 0 && row.completionTokens > 0); assert.equal(row.agentCode, 'itrade-marketing-copy-v1'); }
    const audit = (await db.query("SELECT action,status,request_summary FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId' LIKE $1", [run + '%'])).rows;
    for (const event of ['generation-request', 'generation-list', 'generation-read', 'generation-refresh', 'generation-settle', 'result-update', 'result-export']) {
      if (event === 'generation-list') continue;
      assert.ok(audit.some(row => row.action === 'marketing-task.' + event && row.status === 'success'), 'Missing audit ' + event);
    }
    assert.ok(audit.some(row => row.status === 'failed'));
    return { runs: rows, auditRows: audit.length, supplierMoneyReported: rows.every(row => row.providerReportedCostNanos !== null) };
  });
  await request('persisted-generation-list', generations + '/' + task.id + query(a.id), 200, { headers: headers(0) });
  const report = { status: 'PASS', layer: 'real provider + PostgreSQL + original email sessions + business HTTP', run, checks, generated, modelEvidence };
  writeFileSync(artifact, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, actualModelRuns: generated.length, artifact, generated }));
} catch (error) {
  writeFileSync(artifact, JSON.stringify({ status: 'FAIL', run, checks, generated, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, generated: generated.length, reason: error.message, artifact })); process.exitCode = 1;
}
