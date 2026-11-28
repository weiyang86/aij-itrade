// Actual Orca browser checks. Network barriers delay real responses; no response/body is fabricated.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
await withTestDatabase(async () => {});
const { values } = loadTestState(), credentials = readSyntheticCredentials();
const checks = [], pages = [], run = randomUUID(), artifacts = resolve(root, '.artifacts/itrade-test');
mkdirSync(artifacts, { recursive: true });
function raw(args, input) {
  return execFileSync('orca', args, { cwd: root, encoding: 'utf8', input, maxBuffer: 2 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], timeout: 45000 });
}
function command(args, input) {
  const result = JSON.parse(raw([...args, '--json'], input));
  assert.equal(result.ok, true, result.error?.code ?? 'Orca command failed'); return result.result;
}
function evaluate(page, expression) {
  const result = command(['eval', '--page', page, '--expression', expression]).result;
  return typeof result === 'string' ? JSON.parse(result) : result;
}
function button(page, label) {
  const lines = raw(['snapshot', '--page', page, '--interactive']).split('\n');
  const line = lines.find(line => line.includes('button "' + label + '"') && !line.includes('[disabled'));
  assert.ok(line, 'Enabled button missing: ' + label); return '@' + /ref=(e\d+)/.exec(line)[1];
}
function click(page, label) { command(['click', '--page', page, '--element', button(page, label)]); }
function wait(page, kind, value) { command(['wait', '--page', page, '--' + kind, value]); }
function open(url) { const id = command(['tab', 'create', '--url', url]).browserPageId; pages.push(id); return id; }
function login(page, index) {
  command(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/login']);
  const lines = raw(['snapshot', '--page', page, '--interactive']).split('\n');
  for (const [label, value] of [['邮箱地址', credentials.clients[index].email], ['密码', credentials.clients[index].password]]) {
    const line = lines.find(line => line.includes('textbox "' + label + '"'));
    assert.ok(line, 'Login field missing'); const ref = '@' + /ref=(e\d+)/.exec(line)[1];
    command(['fill', '--page', page, '--element', ref, '--value-stdin'], value);
  }
  click(page, '登录'); wait(page, 'selector', 'nav[aria-label="业务导航"]');
  wait(page, 'text', credentials.clients[index].nickname);
  checks.push({ name: 'real-page-email-login-' + index, pass: true });
}
function installBarrier(page, target) {
  return evaluate(page, `(() => {
    const originalFetch = window.fetch.bind(window), originalBlob = URL.createObjectURL.bind(URL);
    const probe = { downloads: 0, dataHeld: false, meHeld: false, holdMe: false, status: null, signal: null, startedAt: null };
    const me = new Promise(resolve => { probe.releaseMe = () => { probe.holdMe = false; resolve(); }; });
    window.fetch = async (...args) => {
      const url = String(args[0]?.url ?? args[0]);
      if (probe.holdMe && url.endsWith('/client/auth/me')) { probe.meHeld = true; document.documentElement.dataset.b6Me = 'held'; await me; }
      const response = await originalFetch(...args);
      if (url.includes(${JSON.stringify(target)})) {
        probe.status = response.status; probe.signal=args[1]?.signal; probe.startedAt=Date.now(); probe.dataHeld = true; document.documentElement.dataset.b6Data = 'held';
        await new Promise(resolve => { probe.releaseData = resolve; });
      }
      return response;
    };
    URL.createObjectURL = (...args) => { probe.downloads++; return originalBlob(...args); };
    probe.restore = () => { window.fetch = originalFetch; URL.createObjectURL = originalBlob; delete document.documentElement.dataset.b6Me; delete document.documentElement.dataset.b6Data; };
    window.__itradeB6Probe = probe; return { installed: true };
  })()`);
}
async function crossAccountRace(page, auxiliary, target, label, kind) {
  installBarrier(page, target); click(page, label);
  wait(page, 'selector', 'html[data-b6-data="held"]');
  const initial = evaluate(page, `(() => { const p=window.__itradeB6Probe; p.holdMe=true; window.dispatchEvent(new Event('focus')); return {status:p.status,downloads:p.downloads}; })()`);
  assert.equal(initial.status, 200); assert.equal(initial.downloads, 0);
  wait(page, 'selector', 'html[data-b6-me="held"]');
  const hidden = evaluate(page, `({hidden:!!document.querySelector('[inert]') && getComputedStyle(document.querySelector('[inert]')).visibility==='hidden'})`);
  assert.equal(hidden.hidden, true);
  login(auxiliary, 2); // Original AIJ login actually replaces this project's HttpOnly cookie.
  const discarded = evaluate(page, `(async () => { const p=window.__itradeB6Probe; const aborted=!!p.signal?.aborted; p.releaseData(); await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); return {downloads:p.downloads,aborted,heldMilliseconds:Date.now()-p.startedAt}; })()`);
  assert.equal(discarded.downloads, 0);
  assert.equal(discarded.aborted, false, 'A request timeout must not masquerade as the session fence');
  evaluate(page, `(() => { window.__itradeB6Probe.releaseMe(); return {released:true}; })()`);
  wait(page, 'text', credentials.clients[2].nickname);
  const final = evaluate(page, `(() => { const p=window.__itradeB6Probe; const result={downloads:p.downloads,ordinary:document.body.innerText.includes(${JSON.stringify(credentials.clients[2].nickname)})}; p.restore(); delete window.__itradeB6Probe; return result; })()`);
  assert.equal(final.downloads, 0); assert.equal(final.ordinary, true);
  checks.push({ name: kind + '-real-response-held-across-account-switch', serverStatus: initial.status, oldBlobDownloads: final.downloads, hiddenDuringRevalidation: hidden.hidden, timeoutAborted: discarded.aborted, heldMilliseconds: discarded.heldMilliseconds, pass: true });
}
try {
  const page = open(values.WEB_URL + '/ai-itrade/login'), auxiliary = open(values.WEB_URL + '/ai-itrade/login');
  login(page, 1);
  command(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/marketing']);
  wait(page, 'text', '已恢复服务器保存版本');
  await crossAccountRace(page, auxiliary, '/export?', '导出已保存 JSON 快照', 'marketing');
  login(auxiliary, 1);
  command(['goto', '--page', page, '--url', values.WEB_URL + '/ai-itrade/trade-documents']);
  wait(page, 'selector', 'section[aria-label="企业贸易文档管理"]');
  wait(page, 'selector', 'section[aria-label="企业贸易文档管理"] button:enabled');
  click(page, '选择文档');
  const uploadSnapshot = raw(['snapshot', '--page', page, '--interactive']);
  const fileLine = uploadSnapshot.split('\n').find(line => line.includes('button "选择本地文件"') && !line.includes('[disabled'));
  assert.ok(fileLine, 'Native upload control missing');
  const synthetic = resolve(artifacts, 'B6-browser-synthetic-contract-' + run + '.pdf');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n'); writeFileSync(synthetic, pdf, { mode: 0o600 });
  command(['upload', '--page', page, '--element', '@' + /ref=(e\d+)/.exec(fileLine)[1], '--files', synthetic]);
  wait(page, 'text', '文件已上传但未关联');
  click(page, '保存人工复核'); wait(page, 'text', '已保存到服务器');
  const downloaded = resolve(artifacts, 'B6-browser-trade-download-' + run + '.pdf');
  command(['download', '--page', page, '--selector', button(page, '授权取回原文件'), '--path', downloaded]);
  assert.deepEqual(readFileSync(downloaded), pdf);
  checks.push({ name: 'native-browser-upload-association-save-and-download-byte-equality', bytes: pdf.length, pass: true });
  await crossAccountRace(page, auxiliary, '/file?', '授权取回原文件', 'trade-document');
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  writeFileSync(resolve(artifacts, 'B6-business-pages.json'), JSON.stringify({ status: 'PASS', sourceSha, checks, pages, layer: 'actual page login + actual API responses + native PDF upload/download + deliberate response delay' }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', sourceSha, checks: checks.length, pages }));
} catch (error) {
  for (const page of pages) {
    try { evaluate(page, `(() => { const p=window.__itradeB6Probe; if(p){p.releaseData?.();p.releaseMe?.();p.restore();delete window.__itradeB6Probe;} return {restored:true}; })()`); } catch { /* Keep the original failure. */ }
  }
  writeFileSync(resolve(artifacts, 'B6-business-pages.json'), JSON.stringify({ status: 'FAIL', checks, pages, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', checks: checks.length, reason: error.message, pages })); process.exitCode = 1;
}
