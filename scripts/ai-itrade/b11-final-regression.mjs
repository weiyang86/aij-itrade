// Final root fragment: original generic parser and existing service regressions on the ONLY authorized DB.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { createB9TestHttp } = await import('./b9-test-http.mjs');
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], qs = '?' + new URLSearchParams({ enterpriseId: a.id });
const checks = [], pass = name => checks.push({ name, status: 'PASS' });
const query = async (sql, params = []) => (await h.sql(sql, params)).rows;
let stage = 'ready', disabled = false, disabledVersion;
try {
  await h.anonymous('ready', '/ready', 200); await h.login(1);
  const [before] = await query('SELECT count(*)::int n FROM ai_agent_run WHERE project_id=$1', [h.projectId]);
  const header = { 'x-aij-workspace-id': a.workspaceId }, generic = '/client/ai/knowledge';
  const marker = 'b11generic' + randomUUID().replaceAll('-', ''); const ids = [];
  stage = 'original_generic_imports';
  for (const [ext, type, body] of [['txt', 'text/plain', 'orchard dispatch Original synthetic guide.'],
    ['md', 'text/markdown', '# orchard dispatch\nOriginal synthetic guide.'], ['csv', 'text/csv', 'topic,note\norchard dispatch,synthetic guide']]) {
    const form = new FormData(); form.append('documentCode', marker + ext); form.append('title', 'B11原通用导入回归 ' + ext);
    form.append('file', new Blob([body], { type }), 'synthetic.' + ext);
    const created = (await h.client(1, 'generic_import_' + ext, generic + '/documents/import', 201, { method: 'POST', body: form, headers: header })).data;
    ids.push(created.id); assert.equal(created.workspaceId, a.workspaceId);
    const [row] = await query('SELECT content,application_code,application_scope_id,created_by_member_id FROM ai_knowledge_document WHERE id=$1', [created.id]);
    assert.ok(row.content.includes('orchard'));
    assert.equal(row.application_code, null); assert.equal(row.application_scope_id, null); assert.equal(row.created_by_member_id, h.actor(1).id);
  }
  const listed = (await h.client(1, 'generic_list', generic + '/documents?page=1&pageSize=100&status=all', 200, { headers: header })).data;
  for (const id of ids) assert.ok(listed.items.some(row => row.id === id));
  const searched = (await h.client(1, 'generic_search', generic + '/query', 200, { method: 'POST', body: { query: 'orchard dispatch' }, headers: header })).data;
  assert.ok(searched.citations.some(row => ids.includes(row.documentId)));
  const binary = new FormData(); binary.append('documentCode', marker + 'invalid'); binary.append('title', '拒绝PDF'); binary.append('file', new Blob(['%PDF-synthetic'], { type: 'application/pdf' }), 'synthetic.pdf');
  await h.client(1, 'generic_pdf_rejected', generic + '/documents/import', 400, { method: 'POST', body: binary, headers: header });
  pass('original_generic_txt_md_csv_import_list_search_and_invalid_format');
  stage = 'existing_business_read_paths';
  for (const [name, path] of [['marketing', '/marketing-tasks'], ['trade', '/trade-documents'], ['overview', '/business-overview'], ['campaigns', '/campaigns']]) {
    await h.client(1, 'existing_' + name, '/client/plugins/ai-itrade' + path + qs, 200);
  }
  await h.client(1, 'existing_personal_files', '/client/files', 200);
  pass('existing_marketing_trade_overview_campaigns_and_personal_files_reads');
  const ref = (await query('SELECT id FROM ai_knowledge_question WHERE ai_run_id=$1', ['148b7481-3f9f-497f-9d9a-d5e3d0f62d01']))[0]; assert.ok(ref);
  const path = '/client/plugins/ai-itrade/enterprise-knowledge/questions/' + ref.id + qs;
  stage = 'original_account_disable';
  const [actor] = await query('SELECT status,token_version FROM member_user WHERE id=$1', [h.actor(1).id]); assert.equal(actor.status, 'active');
  await h.setActorStatus(1, 'disabled', 'disable_only_active_synthetic'); disabled = true;
  [disabledVersion] = await query('SELECT status,token_version FROM member_user WHERE id=$1', [h.actor(1).id]);
  assert.equal(disabledVersion.status, 'disabled'); assert.ok(disabledVersion.token_version > actor.token_version);
  await h.client(1, 'disabled_question_401', path, 401);
  assert.deepEqual((await query('SELECT status,token_version FROM member_user WHERE id=$1', [h.actor(1).id]))[0], disabledVersion);
  await h.setActorStatus(1, 'active', 'restore_our_active_synthetic'); disabled = false;
  await h.client(1, 'old_session_remains_401', path, 401);
  await h.login(1, true); await h.client(1, 'fresh_session_question_recovers', path, 200);
  pass('original_account_disable_old_session_revocation_fresh_login_recovers');
  const [after] = await query('SELECT count(*)::int n FROM ai_agent_run WHERE project_id=$1', [h.projectId]); assert.equal(after.n, before.n);
  pass('zero_new_model_runs');
  const output = { status: 'PASS', checks, requests: h.requests, syntheticGenericDocumentIds: ids, inferenceRequests: 0, temporaryDisabled: false,
    cleanup: 'Previously-active synthetic operator reenabled through original owner; tokenVersion retained; no preexisting inactive state restored' };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-final-regression.json'), JSON.stringify(output, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, inferenceRequests: 0 }));
} catch (error) {
  if (disabled && disabledVersion && JSON.stringify((await query('SELECT status,token_version FROM member_user WHERE id=$1', [h.actor(1).id]))[0]) === JSON.stringify(disabledVersion)) {
    await h.setActorStatus(1, 'active', 'failure_exact_account_compensation'); disabled = false;
  }
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B11-final-regression-failed.json'), JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message, checks, requests: h.requests, temporaryDisabled: disabled }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, error: error.code ?? error.message, temporaryDisabled: disabled })); process.exitCode = 1;
}
