// Root-only native browser acceptance; no models, credential argv, or injected API results.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, loadTestState } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
const args = process.argv.slice(2), resumeAudit = args.includes('--resume-audit');
assert.deepEqual(args, resumeAudit ? ['--execute', '--resume-audit'] : ['--execute']); loadTestState();
const client = 'c4927f16-530e-40e3-98c2-c1bad15c537f', admin = '120e3d2a-6830-4833-9b89-9ecadd3fd8de';
const enterpriseId = '25584760-4e63-5b97-ade6-0bfb654f1e75', recordId = 'b83e7547-38d1-4f79-ad89-3415409c664b';
const cid = 'b16_4e3d2c8dc67744d2aa2ae135bbba2291_withdraw_original';
const searchUrl = `http://127.0.0.1:4775/ai-itrade/search?enterpriseId=${enterpriseId}&kind=marketing-task&q=B18`;
const auditUrl = `http://127.0.0.1:4775/admin/plugins/ai-itrade/business-audit?enterpriseId=${enterpriseId}&kind=marketing-campaign&correlationId=${cid}`;
const checks = [], receipts = [], startedAt = new Date().toISOString();
let stage = 'client-search';
function cmd(args, input) {
  const result = execFileSync('orca', [...args, '--json'], { encoding: 'utf8', input, timeout: 45000, maxBuffer: 5e6, stdio: ['pipe', 'pipe', 'pipe'] });
  const v = JSON.parse(result); assert.equal(v.ok, true, v.error?.code); return v.result;
}
function snap(page) { return cmd(['snapshot', '--page', page, '--interactive']); }
function ref(page, role, name) {
  const s = snap(page), r = Object.entries(s.refs).find(([, v]) => v.role === role && (typeof name === 'string' ? v.name === name : name.test(v.name)));
  assert.ok(r, String(name)); return '@' + r[0];
}
function click(page, role, name) { return cmd(['click', '--page', page, '--element', ref(page, role, name)]); }
function fill(page, role, name, value) { return cmd(['fill', '--page', page, '--element', ref(page, role, name), '--value-stdin'], value); }
function wait(page, text) { return cmd(['wait', '--page', page, '--text', text, '--timeout', '15000']); }
function goto(page, url) { return cmd(['goto', '--page', page, '--url', url]); }
function evaluate(page, expression) { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; }
function pass(id, detail) { checks.push({ id, status: 'PASS', evidence: 'REAL_NATIVE_UI', detail }); }
function nativeAdminLogin() {
  const actor = JSON.parse(readFileSync(resolve(directory, 'B16-actors.json'), 'utf8')).admins.nativeTarget;
  for (const [name, value] of [['用户名', actor.username], ['密码', actor.password]]) fill(admin, 'textbox', name, value);
  click(admin, 'button', '登 录'); wait(admin, 'B16 纯合成 nativeTarget');
}
try {
  if (resumeAudit) {
    // Explicitly reuse completed native checks after an expired Admin session;
    // never rerun paid models or the two already successful login/download flows.
    const previous = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B18-native-attempt2-failure.json'), 'utf8'));
    assert.equal(previous.status, 'FAIL'); assert.ok(Date.parse(previous.startedAt) >= Date.parse('2026-12-01T01:26:11Z'));
    assert.deepEqual(previous.checks.map(c => c.id), ['business-search', 'trade-pdf-evidence']);
    assert.ok(previous.checks.every(c => c.status === 'PASS' && c.evidence === 'REAL_NATIVE_UI'));
    checks.push(...previous.checks);
  } else {
  goto(client, searchUrl); wait(client, '共 2 条匹配记录');
  fill(client, 'searchbox', '标题关键词', 'B18_no_such_record'); cmd(['keypress', '--page', client, '--key', 'Enter']); wait(client, '共 0 条匹配记录');
  fill(client, 'searchbox', '标题关键词', 'B18'); cmd(['keypress', '--page', client, '--key', 'Enter']); wait(client, '共 2 条匹配记录');
  goto(client, searchUrl + '&pageSize=1'); wait(client, '共 2 条匹配记录');
  click(client, 'button', '下一页'); wait(client, '第 2 页');
  click(client, 'button', /^B18_/); wait(client, '已恢复服务器保存版本');
  const target = snap(client).url; assert.ok(target.includes('/ai-itrade/marketing?') && target.includes('recordId='));
  // One planned native relogin exercises the original email/session chain.
  click(client, 'button', /^账号：/); click(client, 'button', '切换账号 / 退出登录');
  wait(client, '使用 AIJ 账号登录'); goto(client, 'http://127.0.0.1:4775/ai-itrade/login'); wait(client, '邮箱地址');
  const account = readSyntheticCredentials().clients[0];
  fill(client, 'textbox', '邮箱地址', account.email); fill(client, 'textbox', '密码', account.password);
  click(client, 'button', /^登录/); wait(client, '当前企业'); goto(client, searchUrl); wait(client, '共 2 条匹配记录');
  cmd(['reload', '--page', client]); wait(client, '共 2 条匹配记录');
  pass('business-search', { target, keyboardSubmit: true, emptyAndNonempty: true, realPagination: true, refresh: true, nativeRelogin: true });

  const tradeUrl = `http://127.0.0.1:4775/ai-itrade/trade-documents?enterpriseId=${enterpriseId}&recordId=${recordId}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    goto(client, tradeUrl); wait(client, 'JSON v2');
    click(client, 'button', /人工复核报告 \/ 含AI识别来源.*源版本 3/); wait(client, 'PDF 证据包');
    click(client, 'button', '读取证据摘要'); wait(client, '已核验服务端证据摘要');
    const projection = evaluate(client, '({text:document.querySelector("section[aria-label=\\"贸易 PDF 证据包\\"]")?.innerText})');
    assert.ok(projection.text.includes('1 / 2 / 3') && projection.text.includes('2 / 8 / 2'));
    const download = click(client, 'button', '下载证据包 JSON'); wait(client, '合成软件证据包已取回。');
    receipts.push({ operation: 'native-evidence-download', repeat: attempt, downloads: download.effects?.downloads ?? [], projection });
  }
  pass('trade-pdf-evidence', { realSavedReport: 'eb6d6f83-8809-4a35-9a7e-cb9ccb794db7', sourceAcceptedManual: [1, 2, 3], repeatedAfterNavigation: true, nativeReloginBeforeRead: true, download: true });
  }

  stage = 'audit-initial-context'; goto(admin, auditUrl);
  evaluate(admin, '(async()=>{const start=performance.now();while(performance.now()-start<8000){if(document.querySelector("input[type=password]")||document.body.innerText.includes("按已授权企业和业务类型"))return true;await new Promise(r=>setTimeout(r,50));}throw Error("Admin context unavailable")})()');
  if (snap(admin).url.includes('/login')) nativeAdminLogin();
  goto(admin, auditUrl); wait(admin, '共 1 条');
  stage = 'audit-keyboard-filter'; fill(admin, 'textbox', 'CID（精确匹配）', 'b18_empty_native_cid'); cmd(['keypress', '--page', admin, '--key', 'Enter']); wait(admin, '共 0 条');
  fill(admin, 'textbox', 'CID（精确匹配）', cid); cmd(['keypress', '--page', admin, '--key', 'Enter']); wait(admin, '共 1 条');
  stage = 'audit-keyboard-detail'; const detailRef = ref(admin, 'button', /^审计安全详情 /); cmd(['focus', '--page', admin, '--element', detailRef]); cmd(['keypress', '--page', admin, '--key', 'Enter']); wait(admin, '原业务记录 ID');
  cmd(['keypress', '--page', admin, '--key', 'Escape']);
  const closed = evaluate(admin, '(async()=>{const start=performance.now();while(performance.now()-start<5000){if(!document.querySelector("[role=dialog]"))return {closed:true,focus:document.activeElement?.getAttribute("aria-label")};await new Promise(r=>setTimeout(r,50));}return {closed:false}})()');
  assert.equal(closed.closed, true); assert.ok(closed.focus?.startsWith('审计安全详情 '));
  click(admin, 'button', /^审计安全详情 /); wait(admin, '原业务记录 ID');
  stage = 'audit-original-source'; click(admin, 'button', '打开原营销活动台账记录'); wait(admin, '活动详情与来源');
  assert.ok(snap(admin).url.includes('recordId=ff956373-7318-47cb-b1cb-1a814b026bc2'));
  wait(admin, 'ledger.detail');
  // Original ledger access events can fill page one. Read the real second
  // page using its original UI; do not change data, totals or permissions.
  if (!Object.values(snap(admin).refs).some(v => v.role === 'button' && v.name === '按CID查询企业业务审计')) {
    fill(admin, 'textbox', 'Go to', '2'); cmd(['keypress', '--page', admin, '--key', 'Enter']);
  }
  stage = 'audit-ledger-cid-return'; wait(admin, '按CID查询企业业务审计');
  // Focus + native Enter avoids pointer coordinates drifting while the long
  // original Modal scrolls; it invokes the same real button handler.
  cmd(['focus', '--page', admin, '--element', ref(admin, 'button', '按CID查询企业业务审计')]);
  cmd(['keypress', '--page', admin, '--key', 'Enter']);
  cmd(['wait', '--page', admin, '--url', '/business-audit?', '--timeout', '15000']); wait(admin, '已查询：');
  const returnUrl = snap(admin).url;
  assert.ok(new URL(returnUrl).searchParams.get('correlationId'));
  const count = evaluate(admin, '({text:document.querySelector("main")?.innerText})').text.match(/共 (\d+) 条，当前显示/);
  assert.ok(count && Number(count[1]) > 0, 'Real CID may have more than one event; it must not be assumed unique');
  cmd(['reload', '--page', admin]); wait(admin, '共 ' + count[1] + ' 条');
  stage = 'audit-native-relogin'; click(admin, 'button', '退出登录'); wait(admin, '欢迎回来'); nativeAdminLogin();
  goto(admin, auditUrl); wait(admin, '共 1 条');
  pass('enterprise-business-audit', { exactCid: cid, actualSourcesReauthorized: true, returnFromOriginalLedger: true,
    keyboardSubmitAndModal: true, escapeFocusReturn: true, emptyAndNonempty: true, refresh: true, nativeRelogin: true, originalLedgerReturnUrl: returnUrl });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B18-native-core.json'), JSON.stringify({ status: 'PASS', startedAt,
    finishedAt: new Date().toISOString(), checks, receipts, newModelRequests: 0, finalCleanSameHeadScreenshots: 'SEPARATE_REQUIRED' }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks, newModelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B18-native-attempt-failure.json'), JSON.stringify({ status: 'FAIL', startedAt, stage, checks, receipts,
    currentUrl: snap(admin).url, error: String(error.message).split('\n')[0] }, null, 2));
  console.error('Native acceptance failed; completed scopes and sanitized reason saved.'); process.exitCode = 1;
}
