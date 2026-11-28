// Coordinator-only clean-HEAD evidence. Existing Runs only; no new model admission.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';

assert.deepEqual(process.argv.slice(2), ['--execute']);
const artifacts = resolve(root, '.artifacts/itrade-test'), { values } = loadTestState();
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sourceSha = git(['rev-parse', 'HEAD']), checks = [], screenshots = [];
const read = name => JSON.parse(readFileSync(resolve(artifacts, name), 'utf8'));
const child = path => execFileSync(process.execPath, [path, '--execute'], { cwd: root, encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'], timeout: 300000, maxBuffer: 3 * 1024 * 1024 });
function cmd(args, input) {
  const value = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', input,
    stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000, maxBuffer: 3 * 1024 * 1024 }));
  assert.equal(value.ok, true); return value.result;
}
function control(page, role, name) {
  const snapshot = cmd(['snapshot', '--page', page, '--interactive']);
  const entry = Object.entries(snapshot.refs).find(([, value]) => value.role === role && value.name === name);
  assert.ok(entry); return '@' + entry[0];
}
const evaluate = (page, expression) => {
  const value = cmd(['eval', '--page', page, '--expression', expression]).result;
  return typeof value === 'string' ? JSON.parse(value) : value;
};
try {
  assert.equal(git(['status', '--porcelain']), '');
  const runtime = read('runtime.json'); assert.equal(runtime.repository, root); assert.equal(runtime.sourceSha, sourceSha);
  assert.equal(runtime.environment, 'test'); assert.match(runtime.node, /^24\./);
  await withTestDatabase(async () => {});
  for (const url of [values.NEXT_PUBLIC_API_URL + '/ready', ...['/ai-itrade', '/ai-itrade/marketing', '/ai-itrade/trade-documents',
    '/ai-itrade/campaigns', '/ai-itrade/notifications', '/admin/plugins/ai-itrade', '/admin/plugins/ai-itrade/records/marketing',
    '/admin/plugins/ai-itrade/records/trade'].map(path => values.WEB_URL + path)]) {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 200); checks.push({ url, actual: 200 });
  }
  child('scripts/ai-itrade/b8-model-accounting.mjs'); const before = read('B8-model-accounting.json');
  child('scripts/ai-itrade/verify-b8-trade-pages.mjs'); child('scripts/ai-itrade/verify-b8-module-pages.mjs');
  const trade = read('B8-trade-pages.json'), modules = read('B8-module-pages.json');
  for (const report of [trade, modules]) { assert.equal(report.status, 'PASS'); assert.equal(report.sourceHead, sourceSha); }
  const directory = resolve(artifacts, 'B8-screenshots', sourceSha); mkdirSync(directory, { recursive: true });
  for (const image of [...trade.screenshots, ...modules.screenshots]) {
    const target = resolve(directory, image.path.split('/').at(-1)); copyFileSync(resolve(root, image.path), target);
    screenshots.push({ ...image, path: target.slice(root.length + 1), sourceSha });
  }
  const admin = read('B7-admin-pages.json').pages[0];
  await withTestDatabase(async () => {}); cmd(['goto', '--page', admin, '--url', values.WEB_URL + '/admin/plugins/ai-itrade']);
  cmd(['wait', '--page', admin, '--fn', '!!document.querySelector("#admin-login_username")||!!document.querySelector('
    + JSON.stringify('nav[aria-label="AI-iTrade 插件栏目"]') + ')']);
  if (evaluate(admin, '({login:!!document.querySelector("#admin-login_username")})').login) {
    const account = readSyntheticCredentials().admins[0];
    for (const [label, value] of [['用户名', account.username], ['密码', account.password]])
      cmd(['fill', '--page', admin, '--element', control(admin, 'textbox', label), '--value-stdin'], value);
    await withTestDatabase(async () => {}); cmd(['click', '--page', admin, '--element', control(admin, 'button', '登 录')]);
    cmd(['wait', '--page', admin, '--text', account.realName]);
    cmd(['goto', '--page', admin, '--url', values.WEB_URL + '/admin/plugins/ai-itrade']);
  }
  cmd(['wait', '--page', admin, '--text', '主环境概览']);
  for (const width of [1440, 390]) {
    cmd(['viewport', '--page', admin, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    evaluate(admin, '(()=>{document.querySelector("main")?.parentElement.scrollTo(0,0);scrollTo(0,0);return true})()');
    assert.ok(evaluate(admin, '({width:innerWidth,scroll:document.documentElement.scrollWidth})').scroll <= width + 2);
    const path = resolve(directory, 'admin-' + width + '.png'); copyFileSync(cmd(['screenshot', '--page', admin]).path, path);
    screenshots.push({ name: 'admin-original-foundation-shell', width, path: path.slice(root.length + 1), sourceSha });
  }
  child('scripts/ai-itrade/b8-model-accounting.mjs'); const model = read('B8-model-accounting.json');
  assert.equal(model.realProviderAttempts, before.realProviderAttempts); assert.equal(model.budget.cumulativeSlots, before.budget.cumulativeSlots);
  assert.equal(git(['status', '--porcelain']), ''); assert.equal(git(['rev-parse', 'HEAD']), sourceSha);
  const result = { status: 'OWNER_CHECK_PENDING', verification: 'PASS', batch: 'B8', run: 'run_ea85fb033593',
    integrationTask: 'task_514101b43922', startedAt: '2026-11-28T12:16:28Z', deadline: '2026-11-28T22:00:00Z',
    finishedAt: new Date().toISOString(), sourceSha, branch: git(['branch', '--show-current']), workspaceClean: true, runtime, checks, screenshots,
    pageChecks: { trade: trade.checks.length, campaignAndInbox: modules.checks.length }, model,
    formalEvidence: { integration: 'IT-004-D/run-TzHcSg', smoke: 'IT-004/run-PJ9Gw8', campaignLayoutRepair: 'IT-020-A/run-nLMu3u' },
    http: { trade: read('B8-trade-recognition-http.json').status, campaign: read('B8-campaigns-http.json').status,
      inbox: read('B8-in-app-http.json').status, legacyReport: read('B8-report-v1-compat.json').status },
    linear: read('B8-linear-status.json'),
    modules: [{ name: '三类约定文本识别与人工复核报告', path: '/ai-itrade/trade-documents', completeSlice: true },
      { name: '标准活动草稿与版本', path: '/ai-itrade/campaigns', completeSlice: true, reviewPublishLeads: 'BLOCKED' },
      { name: '本人站内消息', path: '/ai-itrade/notifications', completeSlice: false, missing: ['真实跨项目Token', '真实既有跨项目通知资源'] }],
    boundaries: { implementationFragments: 10, pushed: false, deployed: false, foundationReadOnly: true, newBatchStarted: false,
      finalCaptureNewModelRequests: 0, ownerAcceptance: 'PENDING' } };
  writeFileSync(resolve(artifacts, 'B8-closeout.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, verification: result.verification, sourceSha, screenshots: screenshots.length, pageChecks: result.pageChecks }));
} catch {
  writeFileSync(resolve(artifacts, 'B8-closeout.json'), JSON.stringify({ status: 'INCOMPLETE', verification: 'FAIL', sourceSha, checks }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'INCOMPLETE', verification: 'FAIL' })); process.exitCode = 1;
}
