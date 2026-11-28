// Post-commit evidence refresh. No model requests; outputs only safe metadata and synthetic screenshots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), accounts = readSyntheticCredentials(), directory = resolve(root, '.artifacts/itrade-test');
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sourceSha = git(['rev-parse', 'HEAD']); assert.equal(git(['status', '--porcelain']), '', 'Final evidence requires a clean committed workspace');
const read = name => JSON.parse(readFileSync(resolve(directory, name), 'utf8'));
function cmd(args, input) { const x = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', input, maxBuffer: 2 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000 })); assert.equal(x.ok, true, x.error?.code); return x.result; }
function control(page, role, label) { const line = cmd(['snapshot', '--page', page, '--interactive']).snapshot.split('\n').find(x => x.includes(role + ' "' + label + '"') && !x.includes('[disabled')); assert.ok(line, label); return '@' + /ref=(e\d+)/.exec(line)[1]; }
function child(path) { return execFileSync(process.execPath, [path, '--execute'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000, maxBuffer: 2 * 1024 * 1024 }).trim(); }
const checks = [];
try {
  const runtime = read('runtime.json'); assert.equal(runtime.repository, root); assert.equal(runtime.sourceSha, sourceSha); assert.match(runtime.node, /^24\./);
  await withTestDatabase(async () => {});
  for (const url of [values.NEXT_PUBLIC_API_URL + '/ready', values.WEB_URL + '/ai-itrade/marketing', values.WEB_URL + '/ai-itrade/trade-documents', values.WEB_URL + '/admin/plugins/ai-itrade/records/marketing', values.WEB_URL + '/admin/plugins/ai-itrade/records/trade']) {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' }); assert.equal(response.status, 200); checks.push({ url, actual: 200 });
  }
  // Refresh the original synthetic client session after the account-status regression.
  const page = read('B7-business-pages.json').pages[0]; cmd(['viewport', '--page', page, '--width', '1440', '--height', '1000']);
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/login']);
  cmd(['wait', '--page', page, '--selector', 'input[type="password"]']);
  for (const [label, value] of [['邮箱地址', accounts.clients[0].email], ['密码', accounts.clients[0].password]]) cmd(['fill', '--page', page, '--element', control(page, 'textbox', label), '--value-stdin'], value);
  await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', control(page, 'button', '登录')]);
  cmd(['wait', '--page', page, '--selector', 'nav[aria-label="业务导航"]']);
  child('scripts/ai-itrade/verify-b7-layout.mjs'); child('scripts/ai-itrade/verify-b7-admin-pages.mjs'); child('scripts/ai-itrade/b7-model-usage.mjs');
  const client = read('B7-layout.json'), admin = read('B7-admin-pages.json'), model = read('B7-model-usage.json');
  assert.equal(client.status, 'PASS'); assert.equal(admin.status, 'PASS'); assert.equal(model.status, 'PASS');
  assert.equal(client.sourceSha, sourceSha); assert.equal(admin.sourceSha, sourceSha); assert.equal(git(['status', '--porcelain']), '');
  const report = { status: 'OWNER_CHECK_PENDING', verification: 'PASS', batch: 'B7', run: 'run_ea85fb033593', coordinatorTask: 'task_6d30267702bf',
    startedAt: '2026-11-28T03:37:21Z', deadline: '2026-11-28T09:37:21Z', finishedAt: new Date().toISOString(), timezone: 'Asia/Shanghai',
    sourceSha, branch: git(['branch', '--show-current']), workspaceClean: true, runtime, checks,
    modules: [
      { name: '真实营销文案生成与结果版本', url: values.WEB_URL + '/ai-itrade/marketing', issue: '865-183', status: 'Done' },
      { name: '企业文档人工复核报告', url: values.WEB_URL + '/ai-itrade/trade-documents', issue: '865-184', status: 'Done' },
      { name: 'Admin营销及贸易只读台账', urls: ['marketing', 'trade'].map(kind => values.WEB_URL + '/admin/plugins/ai-itrade/records/' + kind), issue: '865-186', status: 'Done' }
    ],
    screenshots: [...client.screenshots, ...admin.screenshots], pageChecks: { client: client.checks.length, admin: admin.checks.length },
    model: { actualProviderAttempts: model.actualProviderAttempts, successfulRuns: model.successfulRuns, reservationSlotsConsumed: model.reservationSlotsConsumed,
      requestHardLimit: model.requestHardLimit, internalConservativeChargeCny: model.internalConservativeChargeCny,
      promptTokens: model.promptTokens, completionTokens: model.completionTokens, actualSupplierFee: model.actualSupplierFee },
    formalEvidence: { bridge: 'IT-011-A/run-Uf4DHI', marketing: 'IT-018-C/run-IIjjcz', marketingPermissionRepair: 'IT-018-D/run-Mp9Ju2',
      reports: 'IT-024-A/run-eK2C44', reportLayoutRepair: 'IT-024-B/run-PDucjs', adminScope: 'IT-007-B/run-PWuOXf', adminLedger: 'IT-005-F/run-qsvwQO',
      preservedHostSmoke: 'IT-004/run-tUqWW8', accountStatusRegression: 'IT-006-B/run-PZN28P' },
    linear: read('B7-linear-status.json'), supplierFaultInjection: 'NOT_RUN; timeout/rate-limit/unknown and in-flight business-commit ordering covered by target tests, not real supplier fault injection',
    remaining: ['112全部账号渠道与SMS验收、113及其他父卡真实前置保持', '图片/发布/线索、OCR/AI贸易风险未接入', 'Admin项目全局统计、完整配置保存、业务写/导出未由本卡验收'],
    boundaries: { implementationFragments: 6, newBatchStarted: false, pushed: false, deployed: false, foundationReadOnly: true, credentialsCommitted: false },
    reproduction: ['PATH=/opt/homebrew/opt/node@24/bin:$PATH', 'node scripts/ai-itrade/test-database.mjs up', 'node scripts/ai-itrade/test-smtp.mjs status # stopped时再start', 'node scripts/ai-itrade/test-host.mjs start # stopped时执行', 'curl -f http://127.0.0.1:4776/api/ready'],
    stop: ['node scripts/ai-itrade/test-host.mjs stop', 'node scripts/ai-itrade/test-smtp.mjs stop', 'node scripts/ai-itrade/test-database.mjs check && docker stop ai-itrade-test-postgres # only if stopping the owned DB; keep volume'] };
  writeFileSync(resolve(directory, 'B7-closeout.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: report.status, verification: report.verification, sourceSha, screenshots: report.screenshots.length, pageChecks: report.pageChecks, workspaceClean: true }));
} catch (error) {
  writeFileSync(resolve(directory, 'B7-closeout.json'), JSON.stringify({ status: 'INCOMPLETE', verification: 'FAIL', sourceSha, checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'INCOMPLETE', reason: error.message })); process.exitCode = 1;
}
