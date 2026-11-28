// Real original Admin login, native controls, records and delayed real responses. No fixture injection.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), base = readSyntheticCredentials(), artifacts = resolve(root, '.artifacts/itrade-test');
const api = JSON.parse(readFileSync(resolve(artifacts, 'B7-admin-ledger-http.json'), 'utf8')); assert.equal(api.status, 'PASS');
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const checks = [], screenshots = [], pages = [], directory = resolve(artifacts, 'B7-admin-screenshots', sourceSha); mkdirSync(directory, { recursive: true });
function raw(args, input) { return execFileSync('orca', args, { cwd: root, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000, maxBuffer: 2 * 1024 * 1024 }); }
function cmd(args, input) { const x = JSON.parse(raw([...args, '--json'], input)); assert.equal(x.ok, true, x.error?.code); return x.result; }
function evaluate(page, expression) { const x = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof x === 'string' ? JSON.parse(x) : x; }
function wait(page, kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
function control(page, role, label) {
  const line = cmd(['snapshot', '--page', page, '--interactive']).snapshot.split('\n').find(x => x.includes(role + ' "' + label) && !x.includes('[disabled'));
  assert.ok(line, 'Enabled ' + role + ' missing: ' + label); return '@' + /ref=(e\d+)/.exec(line)[1];
}
async function click(page, label) { await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', control(page, 'button', label)]); }
async function login(page, index) {
  await withTestDatabase(async () => {}); cmd(['goto', '--page', page, '--url', values.WEB_URL + '/admin']);
  // The original shell renders a disabled logout while its real session is being checked.
  // Wait for that check to settle; an expired session may still redirect to the login form.
  wait(page, 'fn', `!!document.querySelector('#admin-login_username')||[...document.querySelectorAll('button')].some(x=>x.textContent==='退出登录'&&!x.disabled)`);
  if (evaluate(page, `({exit:[...document.querySelectorAll('button')].some(x=>x.textContent==='退出登录'&&!x.disabled)})`).exit) {
    await click(page, '退出登录'); wait(page, 'selector', '#admin-login_username');
  }
  for (const [label, value] of [['用户名', base.admins[index].username], ['密码', base.admins[index].password]]) {
    cmd(['fill', '--page', page, '--element', control(page, 'textbox', label), '--value-stdin'], value);
  }
  await click(page, '登 录'); wait(page, 'text', base.admins[index].realName); checks.push({ name: 'original-native-admin-login-' + index, pass: true });
}
async function openModule(page, kind) {
  await withTestDatabase(async () => {}); cmd(['goto', '--page', page, '--url', values.WEB_URL + '/admin/plugins/ai-itrade/records/' + kind]);
  wait(page, 'selector', 'section[aria-label="业务记录列表"] tbody tr[data-row-key]');
}
async function detail(page, kind) {
  const id = api.records[kind];
  wait(page, 'selector', `tr[data-row-key="${id}"] button`);
  const title = evaluate(page, `({title:document.querySelector('tr[data-row-key="${id}"] button').textContent})`).title;
  await click(page, title); wait(page, 'selector', 'article[aria-label="选中保存版本"]');
  await click(page, '读取关联审计'); wait(page, 'fn', `document.querySelector('section[aria-label="记录详情"]')?.innerText.includes('ledger.detail')`);
  checks.push({ name: kind + '-native-detail-saved-history-and-original-audit', recordId: id, pass: true });
}
function capture(page, kind, width, position) {
  const metrics = evaluate(page, `({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,tables:[...document.querySelectorAll('.ant-table-content')].map(x=>({width:x.clientWidth,scrollWidth:x.scrollWidth,overflow:getComputedStyle(x).overflowX}))})`);
  assert.ok(metrics.scrollWidth <= metrics.width + 2, kind + ' document overflow: ' + JSON.stringify(metrics));
  const image = cmd(['screenshot', '--page', page]), path = resolve(directory, kind + '-' + width + '-' + position + '.png'); copyFileSync(image.path, path);
  screenshots.push({ path, sourceSha, kind, width, position }); checks.push({ name: kind + '-responsive-' + width + '-' + position, metrics, pass: true });
}
try {
  const page = cmd(['tab', 'create', '--url', values.WEB_URL + '/login']).browserPageId;
  const auxiliary = cmd(['tab', 'create', '--url', values.WEB_URL + '/login']).browserPageId; pages.push(page, auxiliary);
  await login(page, 0);
  for (const kind of ['marketing', 'trade']) {
    await openModule(page, kind); await detail(page, kind);
    for (const width of [1440, 390]) {
      cmd(['viewport', '--page', page, '--width', String(width), '--height', '1000']);
      evaluate(page, '(()=>{document.querySelector("main")?.parentElement.scrollTo(0,0);scrollTo(0,0);return {scrolled:true};})()'); capture(page, kind, width, 'top');
      evaluate(page, `(()=>{document.querySelector('article[aria-label="选中保存版本"]').scrollIntoView({block:'start'});return {scrolled:true};})()`); capture(page, kind, width, 'saved-version');
      if (width === 390) {
        evaluate(page, '(()=>{document.querySelector("main")?.parentElement.scrollTo(0,0);return {scrolled:true};})()');
        wait(page, 'fn', `document.querySelector('button[aria-label="打开管理导航"]').getBoundingClientRect().top>=0`);
        // On this Retina host Orca's narrow ref-click doubles CSS coordinates. Use real keyboard navigation.
        let toggleFocused = false;
        for (let i = 0; i < 40 && !toggleFocused; i++) {
          cmd(['keypress', '--page', page, '--key', 'Tab']);
          toggleFocused = evaluate(page, `({label:document.activeElement?.getAttribute('aria-label')})`).label === '打开管理导航';
        }
        assert.equal(toggleFocused, true, 'Navigation toggle must be reachable by native Tab');
        cmd(['keypress', '--page', page, '--key', 'Enter']); wait(page, 'selector', 'aside[role="dialog"]');
        cmd(['keypress', '--page', page, '--key', 'Escape']);
        wait(page, 'fn', `document.activeElement?.getAttribute('aria-label')==='打开管理导航'`);
        assert.equal(evaluate(page, `({label:document.activeElement?.getAttribute('aria-label')})`).label, '打开管理导航');
        checks.push({ name: kind + '-native-drawer-escape-focus-return', pass: true });
      }
    }
    cmd(['viewport', '--page', page, '--width', '1440', '--height', '1000']);
    // Re-open from the server after a real navigation; no component in-memory restoration.
    await openModule(page, kind); await detail(page, kind);
  }
  await openModule(page, 'marketing');
  const id = api.records.marketing, title = evaluate(page, `({title:document.querySelector('tr[data-row-key="${id}"] button').textContent})`).title;
  evaluate(page, `(()=>{const f=window.fetch.bind(window),p={held:false,status:null,signal:null};window.fetch=async(...args)=>{const response=await f(...args);const url=String(args[0]?.url??args[0]);if(url.includes('/admin/ledger/marketing/${id}?')){p.status=response.status;p.signal=args[1]?.signal;p.held=true;document.documentElement.dataset.b7AdminHeld='true';await new Promise(resolve=>{p.release=resolve;});}return response;};p.restore=()=>{window.fetch=f;delete document.documentElement.dataset.b7AdminHeld;};window.__itradeB7AdminProbe=p;return {installed:true};})()`);
  await click(page, title); wait(page, 'selector', 'html[data-b7-admin-held="true"]');
  assert.equal(evaluate(page, '({status:window.__itradeB7AdminProbe.status})').status, 200);
  await login(auxiliary, 1);
  evaluate(page, `(()=>{window.dispatchEvent(new Event('focus'));return {focused:true};})()`); wait(page, 'text', base.admins[1].realName);
  wait(page, 'text', '海外分部（纯合成企业B）');
  const before = evaluate(page, `({exists:!!window.__itradeB7AdminProbe,oldText:document.body.innerText.includes('${id}')})`);
  assert.equal(before.exists, true, 'Full navigation must not replace the response-fence experiment'); assert.equal(before.oldText, false);
  const after = evaluate(page, `(async()=>{const p=window.__itradeB7AdminProbe,aborted=!!p.signal?.aborted;p.release();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const oldText=document.body.innerText.includes('${id}');p.restore();delete window.__itradeB7AdminProbe;return {aborted,oldText};})()`);
  assert.equal(after.aborted, false); assert.equal(after.oldText, false); checks.push({ name: 'actual-200-detail-held-across-real-admin-account-switch', oldRecordDisplayed: false, timeoutAborted: false, pass: true });
  await login(auxiliary, 0); await openModule(page, 'marketing'); await detail(page, 'marketing');
  checks.push({ name: 'original-admin-relogin-server-record-restored', pass: true });
  writeFileSync(resolve(artifacts, 'B7-admin-pages.json'), JSON.stringify({ status: 'PASS', sourceSha, pages, checks, screenshots, note: 'Candidate screenshots; final integrated SHA manifest is refreshed at batch exit.' }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', sourceSha, checks: checks.length, screenshots: screenshots.length, pages }));
} catch (error) {
  for (const page of pages) { try { evaluate(page, `(()=>{const p=window.__itradeB7AdminProbe;if(p){p.release?.();p.restore();delete window.__itradeB7AdminProbe;}return {restored:true};})()`); } catch { /* Preserve first failure. */ } }
  writeFileSync(resolve(artifacts, 'B7-admin-pages.json'), JSON.stringify({ status: 'FAIL', sourceSha, pages, checks, screenshots, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message, pages })); process.exitCode = 1;
}
