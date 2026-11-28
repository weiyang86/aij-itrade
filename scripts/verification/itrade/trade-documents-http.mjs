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
const fixture = buildFixture(base, JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8')));
const accounts = [...base.clients.slice(0, 3), ...JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8')).clients];
const [a, b] = fixture.enterprises, run = 'b6-doc-' + randomUUID(), checks = [], cookies = [], documents = [];
const path = '/client/plugins/ai-itrade/trade-documents', query = id => '?enterpriseId=' + encodeURIComponent(id);
const draft = (text = '纯合成贸易合同原文') => ({ documentType: 'contract', text, fields: [{ id: 'amount', label: '人工金额', value: '100 USD', provenance: 'manual' }] });
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
async function request(name, target, expected, options = {}, binary = false) {
  await withTestDatabase(async () => {});
  const correlationId = run + '-' + name;
  const response = await fetch(values.NEXT_PUBLIC_API_URL + target, { ...options, headers: {
    Origin: values.WEB_URL, ...(options.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
    'x-correlation-id': correlationId, ...options.headers,
  }, signal: AbortSignal.timeout(20000) });
  const accepted = Array.isArray(expected) ? expected : [expected];
  checks.push({ name, path: target, expected, actual: response.status, correlationId, pass: accepted.includes(response.status) });
  assert.ok(accepted.includes(response.status), name + ': expected ' + expected + ', actual ' + response.status);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  if (target.startsWith(path)) assert.match(response.headers.get('cache-control'), /private.*no-store/);
  if (binary && response.status === 200) return { bytes: Buffer.from(await response.arrayBuffer()), response };
  const body = await response.json();
  if (response.status >= 400) { assert.equal(body.data, null); assert.equal(body.error.correlationId, correlationId); }
  return { data: body.data, response, body };
}
const headers = i => ({ cookie: cookies[i] });
const detail = (document, enterprise = a) => path + '/' + document.id + query(enterprise.id);
const filePath = document => path + '/' + document.id + '/file' + query(document.enterpriseId);
async function login(i, label = String(i)) {
  const logged = await request('login-' + label, '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: accounts[i].email, password: accounts[i].password }) });
  cookies[i] = logged.response.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookies[i]);
}
async function create(i, enterprise, name, extra = {}) {
  const result = await request(name, path, 201, { method: 'POST', headers: headers(i), body: JSON.stringify({ enterpriseId: enterprise.id, sourceMode: 'text', draft: draft(run + '-' + name), step: 2, ...extra }) });
  assert.equal(result.data.ownerMemberId, accounts[i].id); assert.equal(result.data.enterpriseId, enterprise.id);
  assert.equal(result.data.synthetic, true); assert.equal(result.data.revision, 1); documents.push(result.data); return result.data;
}
async function upload(i, name) {
  const form = new FormData(); form.append('file', new Blob([pdf], { type: 'application/pdf' }), name + '.pdf');
  return (await request('upload-' + name, '/client/files', 201, { method: 'POST', headers: headers(i), body: form })).data;
}
const update = (i, document, revision, expected, name) => request(name, path + '/' + document.id, expected, {
  method: 'PATCH', headers: headers(i), body: JSON.stringify({ enterpriseId: document.enterpriseId, expectedRevision: revision, draft: draft('人工复核-' + name), step: 3 }),
});
const artifact = resolve(root, '.artifacts/itrade-test/B6-trade-documents-http.json');
try {
  await request('anonymous-list', path + query(a.id), 401);
  for (let i = 0; i < 6; i++) { await login(i); await create(i, i < 3 ? a : b, 'create-' + i); }
  const op = documents[1], normal = documents[2];
  for (let i = 0; i < 6; i++) {
    const enterprise = i < 3 ? a : b;
    const page = (await request('list-' + i, path + query(enterprise.id), 200, { headers: headers(i) })).data;
    assert.ok(page.items.some(row => row.id === documents[i].id)); assert.ok(page.items.every(row => row.enterpriseId === enterprise.id));
    if (i % 3 === 2) assert.ok(!page.items.some(row => row.id === documents[i - 1].id));
    assert.deepEqual((await request('detail-' + i, detail(documents[i], enterprise), 200, { headers: headers(i) })).data.draft, documents[i].draft);
    if (i !== 0) await request('cross-enterprise-' + i, path + query(i < 3 ? b.id : a.id), 403, { headers: headers(i) });
  }
  await request('admin-explicit-enterprise-b', detail(documents[4], b), 200, { headers: headers(0) });
  await request('cross-enterprise-record', detail(documents[4]), 403, { headers: headers(0) });
  await request('cross-user-read', detail(op), 403, { headers: headers(2) });
  await update(2, op, 1, 403, 'cross-user-update');
  await update(2, normal, 1, 200, 'normal-own-update');
  await update(1, op, 1, 200, 'operator-update');
  assert.equal((await update(1, op, 1, 409, 'version-conflict')).body.error.code, 'VERSION_CONFLICT');
  const versions = (await request('versions', path + '/' + op.id + '/versions' + query(a.id), 200, { headers: headers(1) })).data;
  assert.deepEqual(versions.map(row => row.revision), [2, 1]); assert.deepEqual(versions[1].draft, op.draft);
  const file = await upload(1, 'b6-synthetic-contract-' + run.slice(-8));
  const foreignFile = await upload(2, 'b6-other-user-' + run.slice(-8));
  const fileDocument = await create(1, a, 'file-association', { sourceMode: 'file', fileAssetId: file.id, draft: { documentType: 'contract', text: '', fields: [] }, step: 1 });
  assert.equal(fileDocument.file.id, file.id); assert.equal(fileDocument.draft.text, '');
  assert.deepEqual((await request('file-download-content', filePath(fileDocument), 200, { headers: headers(1) }, true)).bytes, pdf);
  assert.deepEqual((await request('authorized-admin-download-other-creator', filePath(fileDocument), 200, { headers: headers(0) }, true)).bytes, pdf);
  await request('anonymous-file', filePath(fileDocument), 401, {}, true);
  await request('unassigned-user-file', filePath(fileDocument), 403, { headers: headers(2) }, true);
  await request('text-has-no-file', filePath(op), 404, { headers: headers(1) }, true);
  for (const [name, bad] of [
    ['foreign-owner-file', { sourceMode: 'file', fileAssetId: foreignFile.id }],
    ['missing-file-id', { sourceMode: 'file', fileAssetId: randomUUID() }],
    ['fake-ai-fields', { draft: { ...draft(), fields: [{ id: 'ocr', label: 'OCR', value: 'fake', provenance: 'provided' }] } }],
    ['forged-owner', { ownerMemberId: accounts[0].id }],
  ]) {
    const expected = name === 'foreign-owner-file' ? 403 : name === 'missing-file-id' ? 404 : 400;
    await request(name, path, expected, { method: 'POST', headers: headers(1), body: JSON.stringify({ enterpriseId: a.id, sourceMode: 'text', draft: draft(), step: 1, ...bad }) });
  }
  await request('origin-write-denied', path, 403, { method: 'POST', headers: { ...headers(1), Origin: 'http://untrusted.invalid' }, body: JSON.stringify({ enterpriseId: a.id, sourceMode: 'text', draft: draft(), step: 1 }) });
  await request('immutable-file-link', path + '/' + fileDocument.id, 400, { method: 'PATCH', headers: headers(1), body: JSON.stringify({ enterpriseId: a.id, expectedRevision: 1, fileAssetId: foreignFile.id, draft: draft(), step: 2 }) });
  const asset = await withTestDatabase(async db => (await db.query('SELECT project_id,deleted_at,checksum,object_key FROM file_asset WHERE id=$1', [file.id])).rows[0]);
  for (const [name, column, value, expected] of [
    ['cross-project-file', 'project_id', 'foreign-project', 403], ['deleted-file', 'deleted_at', new Date(), 403],
    ['missing-object', 'object_key', randomUUID(), 404], ['checksum-corrupt', 'checksum', '0'.repeat(64), 503],
  ]) {
    try {
      await withTestDatabase(db => db.query('UPDATE file_asset SET ' + column + '=$1 WHERE id=$2', [value, file.id]));
      await request(name, filePath(fileDocument), expected, { headers: headers(1) }, true);
      if (column === 'project_id' || column === 'deleted_at') assert.equal((await request(name + '-metadata-hidden', detail(fileDocument), 200, { headers: headers(1) })).data.file, null);
    } finally { await withTestDatabase(db => db.query('UPDATE file_asset SET ' + column + '=$1 WHERE id=$2', [asset[column], file.id])); }
  }
  await withTestDatabase(db => db.query('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', [base.projectId, a.id, op.id, accounts[2].id]));
  try { await request('assigned-read', detail(op), 200, { headers: headers(2) }); await update(2, op, 2, 200, 'assigned-update'); }
  finally { await withTestDatabase(db => db.query('DELETE FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [op.id, accounts[2].id])); }
  await request('assignment-revoked', detail(op), 403, { headers: headers(2) });
  const role = fixture.roles.find(row => row.workspaceId === a.workspaceId && row.code === 'ai-itrade-operator');
  const grant = await withTestDatabase(async db => (await db.query("SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code='plugin.ai-itrade.enterprise.export'", [role.id])).rows[0]);
  assert.equal(grant.deleted_at, null);
  try {
    await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=now() WHERE id=$1', [grant.id]));
    await request('export-revoked-file-denied', filePath(fileDocument), 403, { headers: headers(1) }, true);
    await request('view-after-export-revoked', detail(fileDocument), 200, { headers: headers(1) });
  } finally { await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2', [grant.deleted_at, grant.id])); }
  await request('logout', '/client/auth/logout', 200, { method: 'POST', headers: headers(1) });
  await request('old-session-file-denied', filePath(fileDocument), 401, { headers: headers(1) }, true);
  await login(1, 'relogin');
  assert.equal((await request('relogin-document-restored', detail(op), 200, { headers: headers(1) })).data.revision, 3);
  const pair = await Promise.all([update(1, op, 3, [200, 409], 'concurrent-a'), update(1, op, 3, [200, 409], 'concurrent-b')]);
  assert.deepEqual(pair.map(row => row.response.status).sort(), [200, 409]);
  await withTestDatabase(async db => {
    const { rows } = await db.query("SELECT action,status,request_summary FROM audit_log WHERE module='ai-itrade-business' AND request_summary->>'correlationId' LIKE $1", [run + '%']);
    for (const action of ['create', 'list', 'read', 'update', 'versions', 'download']) assert.ok(rows.some(row => row.action === 'trade-document.' + action && row.status === 'success'), action);
    assert.ok(rows.some(row => row.status === 'failed')); assert.ok(rows.every(row => Object.keys(row.request_summary).every(key => ['correlationId', 'enterpriseId', 'projectId'].includes(key))));
    checks.push({ name: 'original-audit-owner-and-business-file-reference', pass: true, auditRows: rows.length });
  });
  await withTestDatabase(async db => {
    await db.query("CREATE FUNCTION ai_itrade_b6_doc_audit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module='ai-itrade-business' AND NEW.request_summary->>'correlationId' LIKE '" + run + "-audit-fault%' THEN RAISE EXCEPTION 'synthetic audit unavailable'; END IF; RETURN NEW; END $$");
    await db.query('CREATE TRIGGER ai_itrade_b6_doc_audit_fault BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ai_itrade_b6_doc_audit_fault()');
  });
  try {
    await request('audit-fault-create', path, 503, { method: 'POST', headers: headers(1), body: JSON.stringify({ enterpriseId: a.id, sourceMode: 'text', draft: draft(run + '-rollback'), step: 1 }) });
    await request('audit-fault-download', filePath(fileDocument), 503, { headers: headers(1) }, true);
    await withTestDatabase(async db => { assert.equal((await db.query('SELECT count(*)::int AS n FROM ai_itrade_scoped_record WHERE title=$1', [run + '-rollback'])).rows[0].n, 0); });
    checks.push({ name: 'audit-failure-rolls-back-record-and-withholds-real-file-bytes', pass: true });
  } finally { await withTestDatabase(async db => { await db.query('DROP TRIGGER IF EXISTS ai_itrade_b6_doc_audit_fault ON audit_log'); await db.query('DROP FUNCTION IF EXISTS ai_itrade_b6_doc_audit_fault()'); }); }
  mkdirSync(resolve(root, '.artifacts/itrade-test'), { recursive: true });
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  writeFileSync(artifact, JSON.stringify({ status: 'PASS', sourceSha, run, checks, documents: documents.map(({ id, enterpriseId }) => ({ id, enterpriseId })) }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', sourceSha, checks: checks.length, artifact }));
} catch (error) {
  mkdirSync(resolve(root, '.artifacts/itrade-test'), { recursive: true });
  writeFileSync(artifact, JSON.stringify({ status: 'FAIL', run, checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message })); process.exitCode = 1;
}
