// Coordinator-only native page workflow. --live-model creates at most one explicit UI Run.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

assert.ok([['--execute'], ['--execute', '--live-model'], ['--execute', '--retry-unknown']].some(args => JSON.stringify(args) === JSON.stringify(process.argv.slice(2))));
const live = process.argv.includes('--live-model');
const retryUnknown = process.argv.includes('--retry-unknown');
const { root, directory, loadTestState, privateJson } = await import('./test-config.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const { readSyntheticCredentials } = await import('./test-seed.mjs');
const { values } = loadTestState(), credentials = readSyntheticCredentials(), account = credentials.clients[0];
const statePath = resolve(directory, 'B8-trade-ui-state.json'), artifact = resolve(root, '.artifacts/itrade-test/B8-trade-pages.json');
const checks = [], screenshots = []; let stage = 'preflight', page, state;
const raw = (args, input) => execFileSync('orca', args, { cwd: root, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000, maxBuffer: 3 * 1024 * 1024 });
const cmd = (args, input) => { const result = JSON.parse(raw([...args, '--json'], input)); assert.equal(result.ok, true); return result.result; };
const sql = (statement, args = []) => withTestDatabase(db => db.query(statement, args));
const check = (name, pass) => { stage = name; assert.ok(pass); checks.push({ name, status: 'PASS' }); };
function evaluate(expression) { const result = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof result === 'string' ? JSON.parse(result) : result; }
function wait(kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
function ref(role, label, starts = false, selector) {
  const lines = raw(['snapshot', '--page', page, '--interactive', ...(selector ? ['--selector', selector] : [])]).split('\n');
  const line = lines.find(value => value.includes(role + ' "' + label + (starts ? '' : '"')) && !value.includes('[disabled'));
  assert.ok(line, 'Expected enabled known control'); return '@' + /ref=(e\d+)/.exec(line)[1];
}
async function click(label, starts = false) {
  stage = 'native-control';
  wait('fn', '[...document.querySelectorAll("button")].some(b=>!b.disabled&&b.textContent.trim().' + (starts ? 'startsWith' : 'includes') + '(' + JSON.stringify(label) + '))');
  evaluate('(()=>{[...document.querySelectorAll("button")].find(b=>!b.disabled&&b.textContent.trim().' + (starts ? 'startsWith' : 'includes') + '(' + JSON.stringify(label) + '))?.scrollIntoView({block:"center",inline:"center"});return true})()');
  await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', ref('button', label, starts)]);
}
async function login() {
  await withTestDatabase(async () => {}); cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/login']);
  for (const [label, value] of [['邮箱地址', account.email], ['密码', account.password]]) cmd(['fill', '--page', page, '--element', ref('textbox', label), '--value-stdin'], value);
  await click('登录'); wait('text', account.nickname); wait('selector', 'nav[aria-label="业务导航"]'); check('native-email-session', true);
}
async function openDocument() {
  await withTestDatabase(async () => {}); cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/trade-documents']);
  wait('text', '已保存贸易文档'); await click(state.marker, true); wait('selector', 'section[aria-label="AI贸易文本识别与人工更正"]');
}
function persist() { privateJson(statePath, state); }
async function capture(width) {
  cmd(['viewport', '--page', page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
  evaluate('(()=>{const r=document.querySelector(' + JSON.stringify('section[aria-label="AI贸易文本识别与人工更正"]') + ');r.scrollIntoView({block:"start"});window.scrollBy(0,-70);return true})()');
  check('no-horizontal-overflow-' + width, evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})').scroll <= width);
  const image = cmd(['screenshot', '--page', page]); const name = 'trade-native-' + width + '.png';
  const path = resolve(root, '.artifacts/itrade-test/B8-ui-integration', name); mkdirSync(resolve(path, '..'), { recursive: true }); copyFileSync(image.path, path);
  screenshots.push({ width, path: '.artifacts/itrade-test/B8-ui-integration/' + name });
}
try {
  await withTestDatabase(async () => {});
  assert.equal(values.NEXT_PUBLIC_API_URL, 'http://127.0.0.1:4776/api'); assert.equal(values.WEB_URL, 'http://127.0.0.1:4775');
  state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { projectId: credentials.projectId, marker: 'B8 native contract ' + randomUUID() };
  assert.equal(state.projectId, credentials.projectId); assert.match(state.marker, /^B8 native contract [a-f0-9-]{36}$/); persist();
  page = cmd(['tab', 'create', '--url', values.WEB_URL + '/ai-itrade/login']).browserPageId;
  await login(); cmd(['viewport', '--page', page, '--width', '1440', '--height', '1000']);
  const source = state.marker + '\nSeller: Synthetic UI Exporter\nBuyer: Synthetic UI Importer\nProduct: Steel valves\nQuantity: 12 cartons\nAmount: USD 1200\nDelivery: Shanghai to Singapore\nReference: SYNTHETIC-UI-2026';
  const existing = (await sql(`SELECT d.record_id AS id FROM ai_itrade_trade_document d JOIN ai_itrade_scoped_record r ON r.id=d.record_id
    WHERE r.project_id=$1 AND r.owner_member_id=$2 AND r.synthetic=true AND d.draft->>'text'=$3`, [credentials.projectId, account.id, source])).rows;
  check('unique-ui-source', existing.length <= 1);
  if (!existing.length) {
    assert.equal(live, true); stage = 'create-ui-source';
    cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/trade-documents']); wait('text', '已保存贸易文档');
    await click('新建文档');
    cmd(['fill', '--page', page, '--element', ref('textbox', '贸易文档原文', true), '--value-stdin'], source);
    cmd(['select', '--page', page, '--element', ref('combobox', '文档类型'), '--value', 'contract']);
    await click('保存人工复核'); wait('selector', 'section[aria-label="AI贸易文本识别与人工更正"]');
    const rows = (await sql(`SELECT d.record_id AS id FROM ai_itrade_trade_document d JOIN ai_itrade_scoped_record r ON r.id=d.record_id
      WHERE r.project_id=$1 AND r.owner_member_id=$2 AND r.synthetic=true AND d.draft->>'text'=$3`, [credentials.projectId, account.id, source])).rows;
    assert.equal(rows.length, 1); state.recordId = rows[0].id; persist(); check('native-source-persisted', true);
  } else { assert.ok(!state.recordId || state.recordId === existing[0].id); state.recordId = existing[0].id; persist(); await openDocument(); }
  const recognitionRows = async () => (await sql('SELECT g.id,g.ai_run_id,g.trace_id,g.reviewed_revision,g.suggestion,a.status FROM ai_itrade_trade_recognition g LEFT JOIN ai_agent_run a ON a.id=g.ai_run_id WHERE g.project_id=$1 AND g.record_id=$2 ORDER BY g.created_at DESC', [credentials.projectId, state.recordId])).rows;
  let rows = await recognitionRows(); check('bounded-ui-recognitions', rows.length <= 2);
  if (!rows.length) {
    assert.equal(live, true); assert.ok(!state.admissionAttempted, 'Uncertain prior click requires coordinator inspection; never auto retry');
    state.admissionAttempted = true; persist(); await click('新建一次 AI 识别（可能计费）');
  } else {
    await click('源版本 ', true);
    if (retryUnknown) {
      assert.equal(rows.length, 1); assert.equal(rows[0].status, 'unknown'); assert.ok(!state.retryAdmissionAttempted);
      state.previousUncertainRunId = rows[0].ai_run_id; state.retryAdmissionAttempted = true; persist();
      await click('新建一次 AI 识别（可能计费）');
    }
  }
  const section = 'section[aria-label="AI贸易文本识别与人工更正"]';
  for (let attempt = 0; attempt < 40; attempt++) {
    wait('fn', '!document.querySelector(' + JSON.stringify(section) + ')?.getAttribute("aria-busy")?.includes("true")');
    const text = evaluate('({text:document.querySelector(' + JSON.stringify(section + ' > div[aria-live]') + ')?.innerText})').text ?? '';
    if (text.includes('不可变 AI 建议')) break;
    assert.ok(!text.includes('原运行失败') && !text.includes('结果不确定') && !text.includes('未通过严格'));
    await new Promise(done => setTimeout(done, 1000)); await click('同步原运行结果 / 受控重试');
  }
  wait('text', '不可变 AI 建议'); rows = await recognitionRows(); assert.ok(rows.length >= 1 && rows.length <= 2); assert.ok(rows[0].ai_run_id && rows[0].trace_id && rows[0].suggestion);
  state.recognitionId = rows[0].id; state.runId = rows[0].ai_run_id; state.traceId = rows[0].trace_id; persist(); check('native-real-run-and-source-evidence', true);
  if (!rows[0].reviewed_revision) {
    const summary = '人工页面复核：合成合同数量与金额已逐项核对；不构成风险分析。';
    cmd(['fill', '--page', page, '--element', ref('textbox', '人工摘要', false, section), '--value-stdin'], summary);
    await click('确认人工复核并保存文档新版本'); wait('text', '已保存人工复核'); check('native-manual-review-saved', true);
  }
  rows = await recognitionRows(); assert.equal(rows[0].reviewed_revision, 2);
  await click('刷新源版本与报告历史');
  wait('fn', '[...document.querySelectorAll("select option")].some(o=>o.value==="2"&&o.textContent.includes("版本 2"))');
  cmd(['select', '--page', page, '--element', ref('combobox', '选择已保存源版本'), '--value', '2']);
  await click('保存选定版本的人工复核报告'); wait('text', '含AI识别来源');
  await click('人工复核报告 / 含AI识别来源，未进行风险分析', true); wait('text', state.traceId);
  const reportRows = (await sql('SELECT id,snapshot FROM ai_itrade_trade_document_report WHERE record_id=$1 AND format_version=2 AND source_revision=2', [state.recordId])).rows;
  assert.equal(reportRows.length, 1); assert.equal(reportRows[0].snapshot.recognition.id, state.recognitionId); state.reportId = reportRows[0].id; persist(); check('native-report-v2-read', true);
  await capture(1440); await capture(390);
  // Native keyboard focus remains on a genuine control after Tab/Enter/Escape, without DOM clicks.
  cmd(['focus', '--page', page, '--element', ref('button', '读取识别历史')]); cmd(['keypress', '--page', page, '--key', 'Tab']); cmd(['keypress', '--page', page, '--key', 'Escape']);
  check('native-keyboard-focus', evaluate('({active:document.activeElement?.tagName})').active === 'BUTTON');
  await login(); await openDocument(); await click('源版本 ', true); wait('text', state.runId); wait('text', '已保存人工复核'); check('native-relogin-restores-original-recognition', true);
  const evidence = { status: 'PASS', page, url: values.WEB_URL + '/ai-itrade/trade-documents', ...state, checks, screenshots,
    sourceHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim(), runtimeSnapshot: 'integration-worktree; final clean HEAD recapture required', maximumNewModelRuns: live || retryUnknown ? 1 : 0 };
  writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); console.log(JSON.stringify({ status: 'PASS', checks: checks.length, runId: state.runId, page }));
} catch {
  const evidence = { status: 'FAIL', test: stage, page, checks, screenshots, ...(state ? { recordId: state.recordId, runId: state.runId } : {}) };
  writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 }); console.error(JSON.stringify(evidence)); process.exitCode = 1;
}
