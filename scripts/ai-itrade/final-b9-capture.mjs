// Final clean committed HEAD, native pages and original Admin shell. No new inference.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { root, loadTestState } = await import('./test-config.mjs');
const { withTestDatabase } = await import('./test-database.mjs');
const { readSyntheticCredentials } = await import('./test-seed.mjs');
const { values } = loadTestState(), artifacts = resolve(root, '.artifacts/itrade-test');
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const sourceSha = git(['rev-parse', 'HEAD']), read = name => JSON.parse(readFileSync(resolve(artifacts, name), 'utf8'));
const child = path => execFileSync(process.execPath, [path, '--execute'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 });
function cmd(args, input) {
  const r = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, input, encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000, maxBuffer: 4 * 1024 * 1024 })); assert.equal(r.ok, true); return r.result;
}
const checks = [], screenshots = []; let stage = 'clean-head';
try {
  assert.equal(git(['status', '--porcelain']), ''); const runtime = read('runtime.json');
  assert.equal(runtime.repository, root); assert.equal(runtime.sourceSha, sourceSha); assert.equal(runtime.environment, 'test'); assert.match(runtime.node, /^24\./);
  await withTestDatabase(async () => {});
  for (const url of [values.NEXT_PUBLIC_API_URL + '/ready', values.NEXT_PUBLIC_API_URL + '/health', ...[
    '/ai-itrade', '/ai-itrade/business-overview', '/ai-itrade/trade-documents', '/ai-itrade/marketing', '/ai-itrade/campaigns',
    '/ai-itrade/notifications', '/admin/plugins/ai-itrade', '/admin/plugins/ai-itrade/records/marketing', '/admin/plugins/ai-itrade/records/trade'
  ].map(path => values.WEB_URL + path)]) {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) }); assert.equal(response.status, 200);
    if (url.endsWith('/ready')) assert.equal((await response.json()).data.reason, 'READY');
    checks.push({ url, actual: 200 });
  }
  stage = 'native-business-pages'; child('scripts/ai-itrade/b9-model-accounting.mjs'); const before = read('B9-model-accounting.json');
  child('scripts/ai-itrade/verify-b9-pages.mjs'); const native = read('B9-native-pages.json');
  assert.equal(native.status, 'PASS'); assert.equal(native.sourceHead, sourceSha); assert.equal(native.workingTreeClean, true);
  screenshots.push(...native.screenshots);
  stage = 'original-admin-shell'; const page = read('B7-admin-pages.json').pages[0];
  const evaluate = expression => { const result = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof result === 'string' ? JSON.parse(result) : result; };
  const control = (role, name) => { const refs = cmd(['snapshot', '--page', page, '--interactive']).refs;
    const found = Object.entries(refs).find(([, value]) => value.role === role && value.name === name); assert.ok(found); return '@' + found[0]; };
  cmd(['goto', '--page', page, '--url', values.WEB_URL + '/admin/plugins/ai-itrade']);
  cmd(['wait', '--page', page, '--fn', '!!document.querySelector("#admin-login_username")||!!document.querySelector("nav[aria-label=\\"AI-iTrade 插件栏目\\"]")']);
  if (evaluate('({login:!!document.querySelector("#admin-login_username")})').login) {
    const account = readSyntheticCredentials().admins[0];
    for (const [label, value] of [['用户名', account.username], ['密码', account.password]]) cmd(['fill', '--page', page, '--element', control('textbox', label), '--value-stdin'], value);
    await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', control('button', '登 录')]);
    cmd(['wait', '--page', page, '--text', account.realName]); cmd(['goto', '--page', page, '--url', values.WEB_URL + '/admin/plugins/ai-itrade']);
  }
  cmd(['wait', '--page', page, '--text', '主环境概览']);
  const directory = resolve(artifacts, 'B9-screenshots', sourceSha); mkdirSync(directory, { recursive: true });
  for (const width of [1440, 390]) {
    cmd(['viewport', '--page', page, '--width', String(width), '--height', width === 390 ? '844' : '1000', ...(width === 390 ? ['--mobile'] : [])]);
    evaluate('(()=>{document.querySelector("main")?.parentElement.scrollTo(0,0);scrollTo(0,0);return true})()');
    assert.ok(evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})').scroll <= width + 2);
    const destination = resolve(directory, 'admin-' + width + '.png'); copyFileSync(cmd(['screenshot', '--page', page]).path, destination);
    screenshots.push({ name: 'original-foundation-admin', width, sourceHead: sourceSha, path: destination.slice(root.length + 1) });
  }
  stage = 'final-evidence'; child('scripts/ai-itrade/b9-model-accounting.mjs'); const model = read('B9-model-accounting.json');
  assert.equal(model.realProviderAttempts, before.realProviderAttempts); assert.equal(model.budget.cumulativeSlots, before.budget.cumulativeSlots);
  const http = JSON.parse(readFileSync(resolve(root, '.local-data/ai-itrade/test/B9-modules-http.json'), 'utf8')); assert.equal(http.status, 'PASS');
  copyFileSync(resolve(root, '.local-data/ai-itrade/test/B9-modules-http.json'), resolve(artifacts, 'B9-modules-http.json'));
  assert.equal(read('B9-overview-locks.json').status, 'PASS'); assert.equal(read('B9-legacy-reports.json').status, 'PASS');
  assert.equal(git(['status', '--porcelain']), ''); assert.equal(git(['rev-parse', 'HEAD']), sourceSha);
  const result = { status: 'OWNER_CHECK_PENDING', verification: 'PASS', batch: 'B9', run: 'run_ea85fb033593', integrationTask: 'task_06c18e92171f',
    startedAt: '2026-11-28T23:05:28Z', deadline: '2026-11-29T02:30:00Z', finishedAt: new Date().toISOString(), sourceSha,
    workspaceClean: true, runtime, checks, nativeChecks: native.checks.length, screenshots, model,
    http: { status: http.status, requests: http.requests.length, checks: http.checks.length, temporaryObjectsRestored: http.temporaryObjects.length },
    overviewRaces: read('B9-overview-locks.json'), legacyReports: read('B9-legacy-reports.json'),
    noPush: true, noDeploy: true, parentCardsRemainPartial: true, productProgressEstimate: { percent: 40, range: [35, 45], method: 'frozen-scope engineering estimate, not UAT or issue closure ratio' } };
  writeFileSync(resolve(artifacts, 'B9-final.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, verification: 'PASS', sourceSha, screenshots: screenshots.length, modelRequests: model.realProviderAttempts }));
} catch {
  writeFileSync(resolve(artifacts, 'B9-final-failure.json'), JSON.stringify({ status: 'FAIL', stage, sourceSha, checks, screenshots }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage })); process.exitCode = 1;
}
