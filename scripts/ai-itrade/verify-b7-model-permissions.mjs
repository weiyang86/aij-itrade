// No paid generation: test the original revoked model permission against real UI and HTTP.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), base = readSyntheticCredentials(), artifacts = resolve(root, '.artifacts/itrade-test');
const saved = JSON.parse(readFileSync(resolve(artifacts, 'B7-marketing-generation-http.json'), 'utf8')).generated.find(x => x.member === 0);
const page = JSON.parse(readFileSync(resolve(artifacts, 'B7-business-pages.json'), 'utf8')).pages[0], checks = [], run = 'b7-model-permission-' + randomUUID();
function cmd(args, input) { const x = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', input, maxBuffer: 2 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000 })); assert.equal(x.ok, true, x.error?.code); return x.result; }
function evaluate(expression) { const x = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof x === 'string' ? JSON.parse(x) : x; }
function wait(kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
function control(role, label) { const line = cmd(['snapshot', '--page', page, '--interactive']).snapshot.split('\n').find(x => x.includes(role + ' "' + label) && !x.includes('[disabled')); assert.ok(line, label); return '@' + /ref=(e\d+)/.exec(line)[1]; }
let cookie, grant, originalText;
async function request(name, path, expected, body) {
  await withTestDatabase(async () => {});
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method: body ? 'POST' : 'GET', headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': run + '-' + checks.length, ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const result = await response.json(); assert.equal(response.status, expected, name); if (expected >= 400) assert.equal(result.data, null);
  checks.push({ name, expected, actual: response.status }); return { data: result.data, response };
}
async function counts() { return withTestDatabase(async db => (await db.query("SELECT (SELECT count(*)::int FROM ai_agent_run WHERE agent_code='itrade-marketing-copy-v1') AS runs,(SELECT count(*)::int FROM ai_evaluation_budget_reservation q JOIN ai_agent_run r ON r.id=q.id WHERE r.agent_code='itrade-marketing-copy-v1') AS reservations")).rows[0]); }
try {
  cmd(['viewport', '--page', page, '--width', '1440', '--height', '1000']); await withTestDatabase(async () => {});
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/marketing']); wait('text', '已恢复服务器保存版本');
  cmd(['select', '--page', page, '--element', control('combobox', '选择任务'), '--value', saved.taskId]);
  wait('selector', 'section[aria-label="AI 营销文案与结果版本"] textarea:not([readonly])');
  originalText = evaluate(`({text:document.querySelector('section[aria-label="AI 营销文案与结果版本"] textarea').value})`).text;
  const marker = originalText + '\nB7 synthetic unsaved review survives model permission changes.';
  cmd(['fill', '--page', page, '--element', control('textbox', '审阅文案'), '--value-stdin'], marker);
  const login = await request('real-client-login', '/client/auth/login', 200, { email: base.clients[0].email, password: base.clients[0].password });
  cookie = login.response.headers.getSetCookie().find(x => x.startsWith('ai_itrade_test_client_session='))?.split(';')[0]; assert.ok(cookie);
  const negative = (await request('separate-synthetic-task-for-denial', '/client/plugins/ai-itrade/marketing-tasks', 201,
    { enterpriseId: saved.enterpriseId, step: 1, draft: { enterpriseId: saved.enterpriseId, product: 'B7 模型执行权限拒绝专用合成任务', markets: ['东南亚'], countries: ['越南'], languages: ['英语'], goal: '获取潜在客户询盘' } })).data;
  grant = await withTestDatabase(async db => {
    const rows = (await db.query("SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id JOIN client_workspace_membership m ON m.role_id=g.role_id JOIN ai_itrade_enterprise e ON e.workspace_id=m.workspace_id WHERE m.member_id=$1 AND e.id=$2 AND p.code='workspace.ai.execute' AND p.status='active' AND p.deleted_at IS NULL", [base.clients[0].id, saved.enterpriseId])).rows;
    assert.equal(rows.length, 1); assert.equal(rows[0].deleted_at, null); return rows[0];
  });
  const before = await counts();
  try {
    await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL', [grant.id]));
    await withTestDatabase(async () => {}); evaluate('(()=>{window.dispatchEvent(new Event("focus"));return {focused:true};})()');
    wait('text', '当前没有底座模型执行权限');
    assert.equal(evaluate(`({text:document.querySelector('section[aria-label="AI 营销文案与结果版本"] textarea').value})`).text, marker);
    assert.equal(evaluate(`({disabled:[...document.querySelectorAll('section[aria-label="AI 营销文案与结果版本"] button')].find(x=>x.textContent==='新生成一份文案')?.disabled})`).disabled, true);
    await request('revoked-original-execute-permission-real-api-403', '/client/plugins/ai-itrade/marketing-generation/' + negative.id, 403,
      { enterpriseId: saved.enterpriseId, expectedSourceRevision: negative.revision, requestKey: run, language: '英语' });
    assert.deepEqual(await counts(), before); checks.push({ name: 'revoked-execute-ui-disabled-draft-preserved-no-original-ai-admission', pass: true, originalOwnerBefore: before, originalOwnerAfter: await counts() });
  } finally {
    await withTestDatabase(db => db.query('UPDATE client_workspace_role_permission SET deleted_at=$2 WHERE id=$1', [grant.id, grant.deleted_at]));
  }
  await withTestDatabase(async () => {}); evaluate('(()=>{window.dispatchEvent(new Event("focus"));return {focused:true};})()');
  wait('fn', `!document.body.innerText.includes('当前没有底座模型执行权限')&&!!document.querySelector('section[aria-label="AI 营销文案与结果版本"] textarea')`);
  assert.equal(evaluate(`({text:document.querySelector('section[aria-label="AI 营销文案与结果版本"] textarea').value})`).text, marker);
  cmd(['fill', '--page', page, '--element', control('textbox', '审阅文案'), '--value-stdin'], originalText);
  assert.equal(evaluate(`({disabled:[...document.querySelectorAll('section[aria-label="AI 营销文案与结果版本"] button')].find(x=>x.textContent==='新生成一份文案')?.disabled})`).disabled, false);
  checks.push({ name: 'exact-original-grant-restored-draft-retained-and-action-enabled-without-click', pass: true });
  writeFileSync(resolve(artifacts, 'B7-model-permission-pages.json'), JSON.stringify({ status: 'PASS', checks, page, providerCalls: 0 }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, providerCalls: 0 }));
} catch (error) {
  writeFileSync(resolve(artifacts, 'B7-model-permission-pages.json'), JSON.stringify({ status: 'FAIL', checks, page, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message })); process.exitCode = 1;
}
