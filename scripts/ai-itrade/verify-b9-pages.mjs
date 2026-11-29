// Coordinator-only actual native page evidence. Reuses settled Runs; never admits model work.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { root, directory, loadTestState, privateJson } = await import('./test-config.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const { readSyntheticCredentials } = await import('./test-seed.mjs');
const { values } = loadTestState(), credentials = readSyntheticCredentials(), account = credentials.clients[0];
const refs = JSON.parse(readFileSync(resolve(directory, 'B9-analysis-reference.json'), 'utf8')), slot = refs.slots[0];
const statePath = resolve(directory, 'B9-native-state.json'), artifacts = resolve(root, '.artifacts/itrade-test');
let state; try { state = JSON.parse(readFileSync(statePath, 'utf8')); } catch { state = { projectId: credentials.projectId }; }
assert.equal(state.projectId, credentials.projectId); assert.equal(refs.projectId, credentials.projectId);
const checks = [], screenshots = []; let stage = 'preflight';
const page = 'b8adaf9f-ae77-4d1b-a400-065d9031ae2b';
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sourceHead = git(['rev-parse', 'HEAD']), workingTreeClean = git(['status', '--porcelain']) === '';
function cmd(args, input) {
  const r = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, input, encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000, maxBuffer: 4 * 1024 * 1024 }));
  assert.equal(r.ok, true); return r.result;
}
function evaluate(expression) { const value = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof value === 'string' ? JSON.parse(value) : value; }
function wait(kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
function ref(role, name, contains = false) {
  const snapshot = cmd(['snapshot', '--page', page, '--interactive']);
  const row = Object.entries(snapshot.refs).find(([, value]) => value.role === role && (contains ? value.name.includes(name) : value.name === name));
  assert.ok(row, 'Known native control missing'); return '@' + row[0];
}
async function click(name, contains = false) {
  await withTestDatabase(async () => {});
  evaluate('(()=>{[...document.querySelectorAll("button")].find(b=>!b.disabled&&(b.getAttribute("aria-label")||b.textContent).includes(' + JSON.stringify(name) + '))?.scrollIntoView({block:"center"});return true})()');
  return cmd(['click', '--page', page, '--element', ref('button', name, contains)]);
}
const check = (name, pass) => { stage = name; assert.ok(pass, name); checks.push({ name, status: 'PASS' }); };
const sql = (query, params = []) => withTestDatabase(db => db.query(query, params));
const count = async () => (await sql('SELECT (SELECT count(*)::int FROM ai_agent_run) runs,(SELECT count(*)::int FROM ai_evaluation_budget_reservation) slots')).rows[0];
async function openAnalysis() {
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/trade-documents?recordId=' + slot.recordId + '&enterpriseId=' + slot.enterpriseId]);
  wait('selector', 'section[aria-label="贸易分析建议与人工确认"]');
  await click('查看分析 ' + slot.analysisId + '，源版本 ' + slot.sourceRevision);
  wait('text', slot.runId); wait('text', '原模型分析建议 · 待人工核实');
}
async function login() {
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/login']);
  for (const [label, value] of [['邮箱地址', account.email], ['密码', account.password]]) cmd(['fill', '--page', page, '--element', ref('textbox', label), '--value-stdin'], value);
  await click('登录'); wait('text', account.nickname); wait('selector', 'nav[aria-label="业务导航"]');
}
async function capture(name, selector, width) {
  cmd(['viewport', '--page', page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
  evaluate('(()=>{document.querySelector(' + JSON.stringify(selector) + ').scrollIntoView({block:"start"});window.scrollBy(0,-64);return true})()');
  const size = evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})'); check(name + '-viewport-' + width, size.width === width && size.scroll <= width + 2);
  const destination = resolve(artifacts, 'B9-screenshots', sourceHead, name + '-' + width + '.png'); mkdirSync(resolve(destination, '..'), { recursive: true });
  copyFileSync(cmd(['screenshot', '--page', page]).path, destination);
  screenshots.push({ name, width, sourceHead, workingTreeClean, path: destination.slice(root.length + 1) });
}
let before;
try {
  before = await count(); await openAnalysis(); check('native-existing-real-run-and-exact-source', true);
  const source = (await sql('SELECT review_revision FROM ai_itrade_trade_analysis WHERE id=$1 AND record_id=$2 AND project_id=$3', [slot.analysisId, slot.recordId, credentials.projectId])).rows[0];
  const marker = 'B9原生页面合成复核：依据仍需人工核实，不构成合规结论。';
  if (!state.reviewRevision) {
    cmd(['fill', '--page', page, '--element', ref('textbox', '人工分析摘要'), '--value-stdin'], marker);
    await click('确认并追加人工分析版本'); wait('text', '已保存人工版本 ' + (source.review_revision + 1));
    state.reviewRevision = source.review_revision + 1; privateJson(statePath, state);
  }
  const review = (await sql('SELECT content->>\'summary\' AS summary,confirmed_by FROM ai_itrade_trade_analysis_review WHERE analysis_id=$1 AND revision=$2', [slot.analysisId, state.reviewRevision])).rows[0];
  check('native-human-version-persisted', review?.summary === marker && review.confirmed_by === account.id);
  await click('读取人工保存版本历史'); await click('查看已保存人工分析版本 ' + state.reviewRevision);
  await click('保存人工分析版本 ' + state.reviewRevision + ' 的贸易分析建议报告'); wait('text', '贸易分析建议报告 / 待人工核实，不构成合规结论');
  const reports = (await sql('SELECT id FROM ai_itrade_trade_document_report WHERE record_id=$1 AND analysis_id=$2 AND analysis_revision=$3', [slot.recordId, slot.analysisId, state.reviewRevision])).rows;
  check('native-v3-report-persisted-on-original-owner', reports.length === 1); state.reportId = reports[0].id; privateJson(statePath, state);
  await click('刷新源版本与报告历史'); await click(state.reportId, true); wait('selector', 'section[aria-label="已保存报告详情"]');
  const target = resolve(artifacts, 'B9-native-report.json');
  cmd(['download', '--page', page, '--selector', ref('button', '下载选定人工复核报告 JSON'), '--path', target]);
  const downloaded = JSON.parse(readFileSync(target, 'utf8')); check('native-authorized-json-download', downloaded.id === state.reportId && downloaded.snapshot.analysis.runId === slot.runId);
  for (const width of [1440, 390]) await capture('trade-analysis', 'section[aria-label="贸易分析建议与人工确认"]', width);
  cmd(['reload', '--page', page]); wait('selector', 'section[aria-label="贸易分析建议与人工确认"]'); await click('查看分析 ' + slot.analysisId + '，源版本 ' + slot.sourceRevision);
  wait('text', '已保存人工版本 ' + state.reviewRevision); check('native-refresh-recovers-source-and-review', true);
  await click('账号：' + account.nickname, true); await click('切换账号 / 退出登录'); wait('text', '使用 AIJ 账号登录'); await login();
  await openAnalysis(); wait('text', '已保存人工版本 ' + state.reviewRevision); check('native-logout-relogin-recovers-history', true);
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/business-overview?enterpriseId=' + slot.enterpriseId]); wait('text', '当前企业业务处理工作台'); wait('fn', 'document.querySelectorAll("button[aria-label*=查看明细]").length===6');
  const metricControl = () => ref('button', '贸易文档：', true);
  cmd(['focus', '--page', page, '--element', metricControl()]); cmd(['keypress', '--page', page, '--key', 'Enter']); wait('text', '贸易文档 · 记录明细');
  check('native-keyboard-enter-opens-real-details', true);
  for (const days of [7, 90, 30]) { await click('近 ' + days + ' 天'); wait('fn', 'document.querySelector("button[aria-pressed=true]")?.textContent.trim()===' + JSON.stringify('近 ' + days + ' 天')); }
  for (const width of [1440, 390]) await capture('business-overview', 'section[aria-label="当前企业业务处理工作台"]', width);
  await click('活动草稿：', true); wait('text', '活动草稿 · 记录明细'); await click('打开记录：', true); wait('url', '/ai-itrade/campaigns?campaignId='); wait('text', '活动版本');
  const opened = evaluate('({url:location.href,body:document.body.innerText})');
  check('native-campaign-metric-deep-link-opens-saved-record', opened.body.includes(new URL(opened.url).searchParams.get('campaignId')));
  assert.deepEqual(await count(), before); check('native-zero-new-paid-runs', true);
  writeFileSync(resolve(artifacts, 'B9-native-pages.json'), JSON.stringify({ status: 'PASS', sourceHead, workingTreeClean, checks, screenshots, state: { reviewRevision: state.reviewRevision, reportId: state.reportId }, page, newModelRequests: 0 }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, screenshots: screenshots.length, newModelRequests: 0 }));
} catch {
  writeFileSync(resolve(artifacts, 'B9-native-pages.json'), JSON.stringify({ status: 'FAIL', stage, sourceHead, workingTreeClean, checks, screenshots, page }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage })); process.exitCode = 1;
}
