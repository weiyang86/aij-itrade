// Coordinator-only C/D acceptance. Original guarded test DB, actual sessions and APIs, zero model admissions.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const { loadTestState } = await import('./test-config.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const { readSyntheticCredentials } = await import('./test-seed.mjs');
const h = await createB9TestHttp(), { values } = loadTestState(), credentials = readSyntheticCredentials();
const rows = async (sql, params = []) => (await h.sql(sql, params)).rows;
const tokens = new Map(), checks = [], requests = [], temporary = [], cidPrefix = 'b10cd_' + randomUUID().replaceAll('-', '');
const [a, b] = h.fixture.enterprises, prefix = '/plugins/ai-itrade/admin/ledger';
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
let stage = 'preflight'; const check = (name, pass) => { stage = name; assert.ok(pass, name); checks.push({ name, status: 'PASS' }); };
async function admin(index, name, path, expected, options = {}) {
  await withTestDatabase(async () => {});
  const correlationId = cidPrefix + '_' + requests.length;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method: 'GET', redirect: 'error', ...options,
    headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId,
      ...(index === null ? {} : { authorization: 'Bearer ' + tokens.get(index) }), ...options.headers }, signal: AbortSignal.timeout(30000) });
  const row = { name, correlationId, status: response.status, expected, pass: response.status === expected, scoped: path.startsWith(prefix) }; requests.push(row);
  assert.equal(response.status, expected, name + ':' + response.status); assert.equal(response.headers.get('x-correlation-id'), correlationId);
  const body = await response.json(); if (expected >= 400) assert.equal(body.data, null);
  return body.data;
}
const path = (kind, enterpriseId, recordId = '') => `${prefix}/${kind}${recordId ? '/' + recordId : ''}?` + new URLSearchParams({ enterpriseId, pageSize: '50' });
const models = async () => (await rows('SELECT (SELECT count(*)::int FROM ai_agent_run) runs,(SELECT count(*)::int FROM ai_evaluation_budget_reservation) reservations'))[0];
let modelBefore;
try {
  modelBefore = await models();
  for (const index of [0, 1, 2]) {
    const c = credentials.admins[index]; tokens.set(index, (await admin(null, 'admin_login_' + index, '/auth/login', 200,
      { method: 'POST', body: JSON.stringify({ username: c.username, password: c.password }) })).accessToken);
  }
  for (const kind of ['marketing', 'trade']) {
    await admin(null, kind + '_anonymous', path(kind, a.id), 401);
    await admin(2, kind + '_no_function', path(kind, a.id), 403);
    await admin(0, kind + '_foreign_scope', path(kind, b.id), 404);
    await admin(1, kind + '_foreign_scope', path(kind, a.id), 404);
    for (const [index, enterprise] of [[0, a], [1, b]]) {
      const directory = await admin(index, kind + '_directory_' + index, `${prefix}/${kind}/enterprises`, 200);
      check(kind + '-exact-directory-' + index, directory.projectId === h.projectId && directory.enterprises.length === 1 && directory.enterprises[0].id === enterprise.id);
      const list = await admin(index, kind + '_counts_' + index, path(kind, enterprise.id), 200);
      const table = kind === 'marketing' ? 'ai_itrade_marketing_task' : 'ai_itrade_trade_document';
      const count = (await rows('SELECT count(*)::int n FROM ai_itrade_scoped_record r JOIN ' + table + " d ON d.record_id=r.id JOIN ai_itrade_enterprise e ON e.id=r.enterprise_id AND e.project_id=r.project_id WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.kind=$3 AND r.status='active' AND e.status='active'", [h.projectId, enterprise.id, kind === 'marketing' ? 'marketing-task' : 'trade-document']))[0].n;
      check(kind + '-server-count-recalculation-' + index, list.total === count && list.items.every(r => r.enterpriseId === enterprise.id));
    }
  }
  const trade = JSON.parse(readFileSync(resolve(h.directory, 'B9-analysis-reference.json'), 'utf8')).slots[0];
  const legacy = JSON.parse(readFileSync(resolve(h.root, '.artifacts/itrade-test/B9-legacy-reports.json'), 'utf8')).v1;
  const seen = new Set();
  for (const recordId of [legacy.recordId, trade.recordId]) {
    const detail = await admin(0, 'real_report_history', path('trade', a.id, recordId), 200);
    for (const row of detail.history.items.filter(r => r.type === 'report')) {
      const saved = (await rows('SELECT format_version,snapshot FROM ai_itrade_trade_document_report WHERE id=$1 AND record_id=$2', [row.body.reportId, recordId]))[0];
      check('report-' + row.body.formatVersion + '-snapshot-binding', saved && saved.format_version === row.body.formatVersion && Object.keys(row.body).every(k => ['reportId', 'format', 'formatVersion', 'recognition', 'analysis'].includes(k)));
      if (row.body.recognition) assert.equal(row.body.recognition.runId, saved.snapshot.recognition.runId);
      if (row.body.analysis) { assert.equal(row.body.analysis.revision, saved.snapshot.analysis.review.revision); assert.equal(row.body.analysis.runId, saved.snapshot.analysis.runId); }
      seen.add(row.body.formatVersion);
    }
    const audits = await admin(0, 'report_linked_audit', path('trade', a.id, recordId + '/audit'), 200); check('original-linked-audit', audits.total > 0);
  }
  check('real-v1-v2-v3-present', [1, 2, 3].every(v => seen.has(v)));
  // Withdraw only this already-active original grant, then CAS restore exactly our marker.
  const grant = (await rows("SELECT id,status,updated_at::text AS updated_at FROM admin_workspace_grant WHERE project_id=$1 AND sys_user_id=$2 AND workspace_id=$3 AND status='active'", [h.projectId, credentials.admins[0].id, a.workspaceId]))[0];
  assert.ok(grant); const marker = new Date().toISOString().replace('T', ' ').replace('Z', ''), cleanup = { name: 'admin-scope-grant', status: 'NOT_CHANGED' }; temporary.push(cleanup);
  try {
    stage = 'withdraw-admin-grant';
    assert.equal((await h.sql("UPDATE admin_workspace_grant SET status='suspended',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3", [grant.id, marker, grant.updated_at])).rowCount, 1);
    cleanup.status = 'CLEANUP_REQUIRED';
    await admin(0, 'withdrawn_grant', path('trade', a.id), 404);
    const directory = await admin(0, 'withdrawn_directory', prefix + '/trade/enterprises', 200); check('withdrawn-directory-empty', directory.enterprises.length === 0);
  } finally {
    if (cleanup.status === 'CLEANUP_REQUIRED') {
      stage = 'restore-admin-grant';
      assert.equal((await h.sql("UPDATE admin_workspace_grant SET status=$3,updated_at=$4::timestamp WHERE id=$1 AND status='suspended' AND updated_at=$2::timestamp", [grant.id, marker, grant.status, grant.updated_at])).rowCount, 1); cleanup.status = 'REMOVED';
    }
  }
  await admin(0, 'restored_scope', path('trade', a.id), 200);
  stage = 'marketing-restore'; for (const i of [0, 1, 2, 4]) await h.login(i);
  const generated = JSON.parse(readFileSync(resolve(h.root, '.artifacts/itrade-test/B7-marketing-generation-http.json'), 'utf8')).generated;
  const own = generated.find(g => g.member === 0 && g.enterpriseId === a.id), ordinary = generated.find(g => g.member === 2); assert.ok(own && ordinary);
  const base = `/client/plugins/ai-itrade/marketing-generation/${own.taskId}/requests/${own.generationId}`, query = '?enterpriseId=' + a.id;
  const detail = (await h.client(0, 'd_detail', base + query, 200)).data;
  const old = detail.versions.find(v => v.revision === 1); check('restore-real-current-source', detail.generation.sourceIsCurrent && detail.generation.requestedByCurrentMember && old);
  const before = await rows('SELECT revision,text,origin,actor_member_id,ai_run_id,prompt_version,created_at FROM ai_itrade_marketing_result_version WHERE generation_id=$1 ORDER BY revision', [own.generationId]);
  const privatePath = resolve(h.directory, 'B10-marketing-compare.json'); let ref = existsSync(privatePath) ? JSON.parse(readFileSync(privatePath, 'utf8')) : { instanceId: h.owner.instanceId, projectId: h.projectId, ...own };
  assert.equal(ref.instanceId, h.owner.instanceId); assert.equal(ref.generationId, own.generationId);
  if (!ref.restoredRevision) {
    ref = { ...ref, oldRevision: 1, beforeRevision: detail.generation.resultRevision, oldHash: hash(old) }; h.persist('B10-marketing-compare.json', ref);
    const saved = (await h.client(0, 'd_restore_save', base + '/result', 200, { method: 'PATCH', body: { enterpriseId: a.id, expectedResultRevision: ref.beforeRevision, text: old.text } })).data;
    ref.restoredRevision = saved.generation.resultRevision; h.persist('B10-marketing-compare.json', ref);
  }
  const reread = (await h.client(0, 'd_refresh_read', base + query, 200)).data;
  check('new-version-persisted', reread.versions.some(v => v.revision === ref.restoredRevision && v.text === old.text && v.origin === 'edited'));
  const afterOld = await rows('SELECT revision,text,origin,actor_member_id,ai_run_id,prompt_version,created_at FROM ai_itrade_marketing_result_version WHERE generation_id=$1 AND revision<= $2 ORDER BY revision', [own.generationId, detail.generation.resultRevision]);
  check('all-prior-version-bytes-unchanged', hash(before) === hash(afterOld));
  await h.client(0, 'd_conflict', base + '/result', 409, { method: 'PATCH', body: { enterpriseId: a.id, expectedResultRevision: ref.beforeRevision, text: old.text } });
  const exported = (await h.client(0, 'd_export_saved', base + '/versions/' + ref.restoredRevision + '/export' + query, 200)).data;
  check('export-selected-restored-version', exported.version.revision === ref.restoredRevision && exported.version.text === old.text);
  await h.anonymous('d_anonymous', base + query, 401); await h.client(2, 'd_cross_user', base + query, 403); await h.client(4, 'd_cross_enterprise', base + query, 403);
  await h.client(1, 'd_not_requester', base + '/result', 409, { method: 'PATCH', body: { enterpriseId: a.id, expectedResultRevision: reread.generation.resultRevision, text: old.text } });
  await h.client(0, 'd_forged_scope', base + '?enterpriseId=' + b.id, 403);
  await h.client(2, 'd_no_export', `/client/plugins/ai-itrade/marketing-generation/${ordinary.taskId}/requests/${ordinary.generationId}/versions/1/export?enterpriseId=${ordinary.enterpriseId}`, 403);
  const auditCids = [...requests.filter(r => r.scoped).map(r => r.correlationId), ...h.requests.filter(r => r.path.startsWith('/client/plugins/ai-itrade/')).map(r => r.correlationId)];
  for (const cid of auditCids) check('original-cid-audit', (await rows("SELECT id FROM audit_log WHERE module IN ('ai-itrade-admin','ai-itrade-business') AND request_summary->>'correlationId'=$1", [cid])).length > 0);
  check('zero-new-model-runs', hash(await models()) === hash(modelBefore));
  const evidence = { status: 'PASS', checks, requests, clientRequests: h.requests, temporary, newModelRequests: 0,
    marketing: { member: own.member, enterpriseId: own.enterpriseId, taskId: own.taskId, generationId: own.generationId, runId: own.runId,
      restoredRevision: ref.restoredRevision }, adminReportVersions: [...seen].sort() };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B10-cd-http.json'), JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: requests.length + h.requests.length, newModelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B10-cd-http.json'), JSON.stringify({ status: 'FAIL', stage, checks, requests, clientRequests: h.requests, temporary }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, error: String(error.message).slice(0, 240) })); process.exitCode = 1;
}
