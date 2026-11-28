// Coordinator-only native page acceptance. Delays real responses; never fabricates bodies.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';

assert.ok([JSON.stringify(['--execute']), JSON.stringify(['--execute', '--resume-trade'])].includes(JSON.stringify(process.argv.slice(2))));
const resumeTrade = process.argv.includes('--resume-trade');
const { values } = loadTestState(), credentials = readSyntheticCredentials();
const checks = [], pages = [], run = randomUUID(), artifacts = resolve(root, '.artifacts/itrade-test');
mkdirSync(artifacts, { recursive: true });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function raw(args, input) { return execFileSync('orca', args, { cwd: root, encoding: 'utf8', input, maxBuffer: 2 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000 }); }
function cmd(args, input) { const x = JSON.parse(raw([...args, '--json'], input)); assert.equal(x.ok, true, x.error?.code); return x.result; }
function evaluate(page, expression) { const x = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof x === 'string' ? JSON.parse(x) : x; }
function ref(page, role, label) {
  const line = raw(['snapshot', '--page', page, '--interactive']).split('\n').find(x => x.includes(role + ' "' + label + '"') && !x.includes('[disabled'));
  assert.ok(line, 'Enabled control missing: ' + label); return '@' + /ref=(e\d+)/.exec(line)[1];
}
function wait(page, kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
async function click(page, label) { await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', ref(page, 'button', label)]); }
function open(url) { const id = cmd(['tab', 'create', '--url', url]).browserPageId; pages.push(id); return id; }
async function login(page, index) {
  await withTestDatabase(async () => {});
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/login']);
  for (const [label, value] of [['邮箱地址', credentials.clients[index].email], ['密码', credentials.clients[index].password]]) {
    cmd(['fill', '--page', page, '--element', ref(page, 'textbox', label), '--value-stdin'], value);
  }
  await click(page, '登录'); wait(page, 'selector', 'nav[aria-label="业务导航"]'); wait(page, 'text', credentials.clients[index].nickname);
  checks.push({ name: 'native-email-login-' + index, pass: true });
}
function select(page, label, value) { cmd(['select', '--page', page, '--element', ref(page, 'combobox', label), '--value', String(value)]); }
async function marketing(page, taskId) {
  await withTestDatabase(async () => {});
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/marketing']);
  wait(page, 'text', '已恢复服务器保存版本'); select(page, '选择任务', taskId);
  wait(page, 'selector', 'section[aria-label="AI 营销文案与结果版本"] textarea');
}
function installBarrier(page, target) {
  evaluate(page, `(() => {
    const fetch0=window.fetch.bind(window), blob0=URL.createObjectURL.bind(URL);
    const p={downloads:0,dataHeld:false,meHeld:false,holdMe:false,status:null,signal:null};
    const me=new Promise(resolve=>{p.releaseMe=()=>{p.holdMe=false;resolve();};});
    window.fetch=async(...args)=>{const url=String(args[0]?.url??args[0]);
      if(p.holdMe&&url.endsWith('/client/auth/me')){p.meHeld=true;document.documentElement.dataset.b7Me='held';await me;}
      const response=await fetch0(...args);
      if(url.includes(${JSON.stringify(target)})){p.status=response.status;p.signal=args[1]?.signal;p.dataHeld=true;document.documentElement.dataset.b7Data='held';await new Promise(resolve=>{p.releaseData=resolve;});} return response;};
    URL.createObjectURL=(...args)=>{p.downloads++;return blob0(...args);};
    p.restore=()=>{window.fetch=fetch0;URL.createObjectURL=blob0;delete document.documentElement.dataset.b7Me;delete document.documentElement.dataset.b7Data;};
    window.__itradeB7Probe=p;return {installed:true};})()`);
}
async function staleDownload(page, auxiliary, target, label, kind) {
  installBarrier(page, target); await click(page, label); wait(page, 'selector', 'html[data-b7-data="held"]');
  const before = evaluate(page, `(()=>{const p=window.__itradeB7Probe;p.holdMe=true;window.dispatchEvent(new Event('focus'));return {status:p.status,downloads:p.downloads};})()`);
  assert.equal(before.status, 200); assert.equal(before.downloads, 0); wait(page, 'selector', 'html[data-b7-me="held"]');
  assert.equal(evaluate(page, `({hidden:!!document.querySelector('[inert]')&&getComputedStyle(document.querySelector('[inert]')).visibility==='hidden'})`).hidden, true);
  await login(auxiliary, 2);
  const after = evaluate(page, `(async()=>{const p=window.__itradeB7Probe;const aborted=!!p.signal?.aborted;p.releaseData();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {downloads:p.downloads,aborted};})()`);
  assert.equal(after.downloads, 0); assert.equal(after.aborted, false);
  evaluate(page, `(()=>{window.__itradeB7Probe.releaseMe();return {released:true};})()`); wait(page, 'text', credentials.clients[2].nickname);
  const end = evaluate(page, `(()=>{const p=window.__itradeB7Probe;const downloads=p.downloads;p.restore();delete window.__itradeB7Probe;return {downloads};})()`);
  assert.equal(end.downloads, 0); checks.push({ name: kind + '-real-200-across-identity-change', pass: true, serverStatus: 200, oldBlobDownloads: 0, timeoutAborted: false });
}
try {
  await withTestDatabase(async () => {});
  const api = JSON.parse(readFileSync(resolve(artifacts, 'B7-marketing-generation-http.json'), 'utf8'));
  assert.equal(api.status, 'PASS'); const task = api.generated.find(x => x.member === 0);
  const trade = JSON.parse(readFileSync(resolve(artifacts, 'B7-trade-reports-http.json'), 'utf8'));
  assert.equal(trade.status, 'PASS'); const document = trade.documents[0];
  let page, auxiliary;
  if (resumeTrade) {
    const previous = JSON.parse(readFileSync(resolve(artifacts, 'B7-business-pages.json'), 'utf8'));
    assert.equal(previous.status, 'FAIL'); assert.equal(previous.checks.at(-1)?.name, 'marketing-result-relogin-persisted-version-restored');
    checks.push(...previous.checks); pages.push(...previous.pages); [page, auxiliary] = previous.pages;
  } else {
  page = open(values.WEB_URL + '/ai-itrade/login'); auxiliary = open(values.WEB_URL + '/ai-itrade/login');
  await login(page, 0); await marketing(page, task.taskId);
  // Exactly one deliberate real supplier invocation; no automatic paid retries.
  await click(page, '新生成一份文案');
  for (let i = 0; i < 30; i++) {
    wait(page, 'fn', `!document.querySelector('section[aria-label="AI 营销文案与结果版本"]')?.getAttribute('aria-busy')?.includes('true')`);
    const state = evaluate(page, `({text:document.querySelector('section[aria-label="AI 营销文案与结果版本"]')?.innerText})`).text;
    if (state.includes('生成完成 ·')) break;
    assert.ok(!state.includes('模型执行失败') && !state.includes('结果不确定'), 'Real generation failed; do not automatically retry');
    await new Promise(r => setTimeout(r, 1000)); await click(page, '刷新生成状态');
  }
  wait(page, 'selector', 'section[aria-label="AI 营销文案与结果版本"] textarea:not([readonly])');
  const original = evaluate(page, `({text:document.querySelector('section[aria-label="AI 营销文案与结果版本"] textarea').value})`).text;
  assert.ok(original.length > 20); const edited = original + '\nB7 native keyboard review — synthetic acceptance only.';
  cmd(['fill', '--page', page, '--element', ref(page, 'textbox', '审阅文案'), '--value-stdin'], edited);
  cmd(['keypress', '--page', page, '--key', 'Tab']);
  assert.equal(evaluate(page, `({name:document.activeElement?.textContent})`).name, '保存审阅为新版本');
  await withTestDatabase(async () => {}); cmd(['keypress', '--page', page, '--key', 'Enter']);
  wait(page, 'text', '已保存服务器结果版本 2');
  const file = resolve(artifacts, 'B7-native-marketing-' + run + '.json');
  await withTestDatabase(async () => {}); cmd(['download', '--page', page, '--selector', ref(page, 'button', '导出选定结果版本 JSON'), '--path', file]);
  const exported = JSON.parse(readFileSync(file, 'utf8')); assert.equal(exported.version.text, edited); assert.equal(exported.version.revision, 2);
  checks.push({ name: 'native-real-generate-tab-enter-save-selected-version-download', pass: true, taskId: task.taskId, runId: exported.version.runId, bytesSha256: hash(readFileSync(file)) });
  await staleDownload(page, auxiliary, '/marketing-generation/', '导出选定结果版本 JSON', 'marketing-result');
  await login(auxiliary, 0); await marketing(page, task.taskId);
  wait(page, 'fn', `document.querySelector('section[aria-label="AI 营销文案与结果版本"] textarea')?.value.endsWith('B7 native keyboard review — synthetic acceptance only.')`);
  checks.push({ name: 'marketing-result-relogin-persisted-version-restored', pass: true });
  }
  await withTestDatabase(async () => {}); cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/trade-documents']);
  wait(page, 'selector', 'section[aria-label="企业贸易文档管理"] button:enabled');
  const documentButton = raw(['snapshot', '--page', page, '--interactive']).split('\n').find(x => x.includes('button "' + trade.run + '-doc-a-admin-revision-1 '));
  assert.ok(documentButton, 'Server-listed synthetic admin document missing');
  await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', '@' + /ref=(e\d+)/.exec(documentButton)[1]]);
  wait(page, 'text', '人工复核报告历史');
  select(page, '选择已保存源版本', 1); await click(page, '保存选定版本的人工复核报告');
  wait(page, 'selector', 'section[aria-label="已保存报告详情"]');
  const reportFile = resolve(artifacts, 'B7-native-trade-report-' + run + '.json');
  await withTestDatabase(async () => {}); cmd(['download', '--page', page, '--selector', ref(page, 'button', '下载选定人工复核报告 JSON'), '--path', reportFile]);
  const report = JSON.parse(readFileSync(reportFile, 'utf8'));
  assert.equal(report.snapshot.source.recordId, document.id); assert.equal(report.snapshot.source.sourceRevision, 1);
  checks.push({ name: 'native-old-source-manual-report-save-history-download', pass: true, recordId: document.id, reportId: report.id, bytesSha256: hash(readFileSync(reportFile)) });
  await staleDownload(page, auxiliary, '/reports/', '下载选定人工复核报告 JSON', 'trade-report');
  await login(auxiliary, 0);
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  writeFileSync(resolve(artifacts, 'B7-business-pages.json'), JSON.stringify({ status: 'PASS', sourceSha, checks, pages, run, note: 'Working candidates on sourceSha; final screenshots stamped after integration.' }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', sourceSha, checks: checks.length, pages, realSupplierCalls: resumeTrade ? 0 : 1, reusedMarketingEvidence: resumeTrade }));
} catch (error) {
  for (const page of pages) { try { evaluate(page, `(()=>{const p=window.__itradeB7Probe;if(p){p.releaseData?.();p.releaseMe?.();p.restore();delete window.__itradeB7Probe;}return {restored:true};})()`); } catch { /* Preserve initial failure. */ } }
  writeFileSync(resolve(artifacts, 'B7-business-pages.json'), JSON.stringify({ status: 'FAIL', checks, pages, run, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, pages, reason: error.message })); process.exitCode = 1;
}
