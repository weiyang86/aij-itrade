import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadTestState, root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';
import { enterpriseAccountsPath } from '../../ai-itrade/enterprise-fixtures/main.mjs';
import { buildFixture } from '../../ai-itrade/enterprise-fixtures/fixtures.mjs';

const { values } = loadTestState(), base = readSyntheticCredentials();
const extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8')), fixture = buildFixture(base, extra);
const directory = resolve(root, '.artifacts/itrade-test'), results = [], trace = [];
mkdirSync(directory, { recursive: true });
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const run = 'it005-' + randomUUID(), path = '/client/plugins/ai-itrade';
const [a, b] = fixture.enterprises;
const contextPath = id => path + '/enterprise-context?enterpriseId=' + encodeURIComponent(id);
async function request(id, target, expected, options = {}) {
  await withTestDatabase(async () => {});
  const correlationId = run + '-' + id, startedAt = new Date().toISOString();
  const response = await fetch(values.NEXT_PUBLIC_API_URL + target, { ...options,
    headers: { 'Content-Type': 'application/json', Origin: values.WEB_URL, 'x-correlation-id': correlationId, ...options.headers }, signal: AbortSignal.timeout(15000) });
  const body = await response.json();
  const item = { id, path: target, status: response.status, expected, correlationId, responseCorrelationId: response.headers.get('x-correlation-id'), pass: response.status === expected };
  trace.push({ startedAt, ...item }); results.push(item);
  assert.equal(response.status, expected, id); assert.equal(item.responseCorrelationId, correlationId);
  if (target.startsWith(path)) assert.match(response.headers.get('cache-control'), /private.*no-store/);
  if (expected !== 200) { assert.equal(body.data, null); assert.equal(body.error.correlationId, correlationId); }
  return { data: body.data, response };
}
async function login(account, id) {
  const { response } = await request('login-' + id, '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
  const cookie = response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie); return cookie;
}
const headers = cookie => ({ cookie });
function verifyContext(data, company, account, count) {
  assert.equal(data.enterprise.id, company.id); assert.equal(data.enterprise.workspaceId, company.workspaceId);
  assert.equal(data.host.currentScope.id, company.workspaceId); assert.notEqual(data.host.currentScope.name, company.name);
  assert.equal(data.host.identity.id, account.id); assert.equal(data.host.project.id, base.projectId);
  assert.deepEqual(data.enterprise.rights, { view: true, operate: false, export: false });
  assert.equal(data.records.length, count); assert.equal(data.enterprise.synthetic, true);
  for (const record of data.records) {
    assert.equal(record.enterpriseId, company.id); assert.equal(record.synthetic, true); assert.match(record.sourceRef, /^urn:ai-itrade:synthetic:/);
    assert.deepEqual(Object.keys(record).sort(), ['access', 'enterpriseId', 'id', 'kind', 'sourceRef', 'synthetic', 'title']);
  }
}
try {
  await withTestDatabase(async (_db, identity) => results.push({ id: 'owned-test-target', identity, pass: true }));
  await request('anonymous-directory', path + '/enterprises', 401);
  await request('anonymous-context', contextPath(a.id), 401);
  const cookies = [];
  const accounts = [...base.clients.slice(0, 3), ...extra.clients];
  for (const [i, account] of accounts.entries()) {
    const cookie = await login(account, String(i)); cookies.push(cookie);
    const company = i < 3 ? a : b, isUser = i % 3 === 2;
    const data = (await request('directory-' + i, path + '/enterprises', 200, { headers: headers(cookie) })).data;
    assert.equal(data.identity.id, account.id); assert.equal(data.homeEnterpriseId, company.id);
    assert.deepEqual(data.enterprises.map(x => x.id).sort(), (i === 0 ? [a.id, b.id] : [company.id]).sort());
    const context = (await request('context-' + i, contextPath(company.id), 200, { headers: headers(cookie) })).data;
    verifyContext(context, company, account, isUser ? 2 : 3);
    if (isUser) assert.deepEqual(context.records.map(x => x.access).sort(), ['assigned', 'own']);
    if (i !== 0) await request('cross-enterprise-denied-' + i, contextPath(i < 3 ? b.id : a.id), 403, { headers: headers(cookie) });
  }
  verifyContext((await request('explicit-admin-cross-enterprise', contextPath(b.id), 200, { headers: headers(cookies[0]) })).data, b, accounts[0], 3);
  await request('missing-selection', path + '/enterprise-context', 400, { headers: headers(cookies[0]) });
  await request('ambiguous-selection', contextPath(a.id) + '&enterpriseId=' + b.id, 403, { headers: headers(cookies[0]) });
  await request('forged-enterprise', contextPath('forged-enterprise-id'), 403, { headers: headers(cookies[0]) });
  await request('forged-workspace-as-enterprise', contextPath(b.workspaceId), 403, { headers: headers(cookies[0]) });
  await request('client-cannot-claim-role-or-project', contextPath(b.id) + '&role=admin&projectId=' + base.projectId, 403, { headers: { ...headers(cookies[1]), 'x-aij-workspace-id': b.workspaceId } });
  verifyContext((await request('foreign-header-does-not-change-derived-scope', contextPath(a.id), 200, { headers: { ...headers(cookies[1]), 'x-aij-workspace-id': b.workspaceId } })).data, a, accounts[1], 3);
  const cookieName = cookies[0].split('=')[0];
  await request('tampered-cookie', path + '/enterprises', 401, { headers: headers(cookieName + '=invalid') });
  const outsider = await login(base.clients[3], 'outsider');
  await request('unmapped-role-is-not-business-admin', path + '/enterprises', 403, { headers: headers(outsider) });
  // Every write uses the guarded connection. Every mutated fact is restored in finally.
  const cross = await withTestDatabase(async db => (await db.query('SELECT id,status,disabled_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2', [base.clients[0].id, b.workspaceId])).rows[0]);
  assert.ok(cross); assert.equal(cross.status, 'active');
  try {
    await withTestDatabase(db => db.query('UPDATE client_workspace_membership SET status=$1,disabled_at=NOW() WHERE id=$2', ['disabled', cross.id]));
    const data = (await request('membership-disabled-directory-revalidated', path + '/enterprises', 200, { headers: headers(cookies[0]) })).data;
    assert.deepEqual(data.enterprises.map(x => x.id), [a.id]);
    await request('membership-disabled-context-denied', contextPath(b.id), 403, { headers: headers(cookies[0]) });
  } finally { await withTestDatabase(db => db.query('UPDATE client_workspace_membership SET status=$1,disabled_at=$2 WHERE id=$3', [cross.status, cross.disabled_at, cross.id])); }
  const roleB = fixture.roles.find(role => role.workspaceId === b.workspaceId && role.code === 'ai-itrade-admin');
  const grant = await withTestDatabase(async db => (await db.query('SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code=$2', [roleB.id, 'workspace.context.read'])).rows[0]);
  assert.ok(grant); assert.equal(grant.deleted_at, null);
  try {
    await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=NOW() WHERE id=$1', [grant.id]));
    assert.deepEqual((await request('revoked-grant-directory-revalidated', path + '/enterprises', 200, { headers: headers(cookies[0]) })).data.enterprises.map(x => x.id), [a.id]);
    await request('revoked-grant-context-denied', contextPath(b.id), 403, { headers: headers(cookies[0]) });
  } finally { await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2', [grant.deleted_at, grant.id])); }
  const user = accounts[2], assigned = fixture.ownership.mappings.find(x => x.enterpriseId === a.id && x.assigneeMemberIds.includes(user.id));
  try {
    await withTestDatabase(db => db.query('DELETE FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [assigned.id, user.id]));
    const data = (await request('assignment-revocation-revalidated', contextPath(a.id), 200, { headers: headers(cookies[2]) })).data;
    verifyContext(data, a, user, 1); assert.equal(data.records[0].access, 'own');
  } finally { await withTestDatabase(db => db.query('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [base.projectId, a.id, assigned.id, user.id])); }
  try {
    await withTestDatabase(db => db.query('UPDATE ai_itrade_enterprise SET status=$1 WHERE id=$2 AND project_id=$3', ['disabled', b.id, base.projectId]));
    await request('inactive-enterprise-denied', contextPath(b.id), 403, { headers: headers(cookies[0]) });
  } finally { await withTestDatabase(db => db.query('UPDATE ai_itrade_enterprise SET status=$1 WHERE id=$2 AND project_id=$3', [b.status, b.id, base.projectId])); }
  const member = await withTestDatabase(async db => (await db.query('SELECT status FROM member_user WHERE id=$1', [user.id])).rows[0]); assert.equal(member.status, 'active');
  try {
    await withTestDatabase(db => db.query('UPDATE member_user SET status=$1 WHERE id=$2', ['disabled', user.id]));
    await request('disabled-account-old-session-denied', contextPath(a.id), 401, { headers: headers(cookies[2]) });
  } finally { await withTestDatabase(db => db.query('UPDATE member_user SET status=$1 WHERE id=$2', [member.status, user.id])); }
  await request('restored-user-access', contextPath(a.id), 200, { headers: headers(cookies[2]) });
  await request('logout-current-session', '/client/auth/logout', 200, { method: 'POST', headers: headers(cookies[2]) });
  await request('revoked-session-denied', contextPath(a.id), 401, { headers: headers(cookies[2]) });
  await withTestDatabase(async db => {
    const ids = trace.filter(row => row.path.startsWith(path) && [200, 400, 403].includes(row.status)).map(row => row.correlationId);
    const { rows } = await db.query('SELECT action,status,request_summary->>\'correlationId\' AS "correlationId" FROM audit_log WHERE module=$1 AND request_summary->>\'correlationId\'=ANY($2::text[])', ['ai-itrade-enterprise', ids]);
    for (const id of ids) assert.equal(rows.filter(row => row.correlationId === id).length, 1, 'one server audit per read/denial');
    results.push({ id: 'server-success-and-denial-audit-correlated', pass: true, auditCount: rows.length });
  });
  writeFileSync(resolve(directory, 'B3-enterprise-http.json'), JSON.stringify({ status: 'PASS', at: new Date().toISOString(), sourceSha, run, checks: results.length, results, syntheticOnly: true, testedRevocationsRestored: true }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', checks: results.length, syntheticOnly: true, testedRevocationsRestored: true }));
} catch (error) {
  writeFileSync(resolve(directory, 'B3-enterprise-http.json'), JSON.stringify({ status: 'FAIL', sourceSha, run, results, error: error.message }, null, 2) + '\n');
  console.error(error.message); process.exitCode = 1;
} finally {
  // Never retain login bodies, passwords, Cookie, tokens or entire protected responses.
  writeFileSync(resolve(directory, 'B3-enterprise-request-trace.jsonl'), trace.map(row => JSON.stringify(row)).join('\n') + '\n');
}
