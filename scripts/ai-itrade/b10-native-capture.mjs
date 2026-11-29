// Native Orca browser evidence. No request injection, app state access or credentials.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const allowDirty = process.argv[2] === '--allow-dirty';
assert.deepEqual(process.argv.slice(2), allowDirty ? ['--allow-dirty'] : ['--execute']);
const root = process.cwd(), sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
assert.ok(allowDirty || !dirty, 'Final evidence requires clean committed HEAD');
const admin = 'a85815e4-5cc8-45e3-a0bf-0ffb6f35027a', client = 'b8adaf9f-ae77-4d1b-a400-065d9031ae2b';
const directory = resolve(root, '.artifacts/itrade-test/B10-screens'); mkdirSync(directory, { recursive: true });
function orca(...args) {
  const result = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024 }));
  assert.equal(result.ok, true, result.error?.code); return result.result;
}
function evaluate(page, expression) {
  const value = orca('eval', '--page', page, '--expression', expression).result;
  return typeof value === 'string' ? JSON.parse(value) : value;
}
function controls(page) { return execFileSync('orca', ['snapshot', '--page', page, '--interactive'], { encoding: 'utf8', timeout: 30000 }); }
function enter(page, ref) { orca('focus', '--page', page, '--element', '@' + ref); return orca('keypress', '--page', page, '--key', 'Enter'); }
function find(page, pattern) { const match = controls(page).match(pattern); assert.ok(match, 'Expected real native control'); return match[1]; }
const shots = [], checks = [];
let stage = 'admin';
async function capture(name, page, selector) {
  for (const width of [1440, 390]) {
    orca('viewport', '--page', page, '--width', String(width), '--height', width === 1440 ? '1000' : '844', ...(width === 390 ? ['--mobile'] : []));
    if (selector) orca('eval', '--page', page, '--expression', `document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:"start"});window.scrollBy(0,-80)`);
    orca('wait', '--page', page, '--fn', `window.innerWidth === ${width}`, '--timeout', '10000');
    const geometry = evaluate(page, 'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(JSON.stringify({width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth})))))');
    assert.equal(geometry.width, width); assert.ok(geometry.scrollWidth <= width, name + ': viewport overflow');
    if (name === 'marketing-compare') {
      const cells = evaluate(page, 'JSON.stringify([...document.querySelectorAll("[aria-label=\\"营销文案版本比较与恢复\\"] dl dd")].map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})))');
      assert.ok(cells.length >= 14 && cells.every(cell => cell.width >= 120 && cell.height <= 120), 'Version provenance must remain readable');
    }
    const shot = orca('screenshot', '--page', page), file = resolve(directory, name + '-' + width + '.png'); copyFileSync(shot.path, file);
    const png = readFileSync(file), pixelWidth = png.readUInt32BE(16);
    // Native screenshot may omit the OS scrollbar gutter. Preserve original pixels.
    assert.ok(pixelWidth === width || pixelWidth === geometry.clientWidth);
    shots.push({ name, width, pixelWidth, file, sourceSha, geometry });
  }
}
try {
  orca('goto', '--page', admin, '--url', 'http://127.0.0.1:4775/admin/plugins/ai-itrade');
  orca('wait', '--page', admin, '--text', '企业业务记录概览');
  orca('wait', '--page', admin, '--text', '来自该功能原台账');
  checks.push({ name: 'admin-real-granted-enterprise-and-both-counts', status: 'PASS' });
  await capture('admin', admin, '[aria-label="业务记录"]');
  stage = 'marketing';
  orca('goto', '--page', client, '--url', 'http://127.0.0.1:4775/ai-itrade/marketing?recordId=f2efae22-c5cf-493e-96e1-b225222e0556');
  orca('wait', '--page', client, '--text', '版本比较与恢复');
  orca('wait', '--page', client, '--text', '最新保存结果 4');
  const ref = find(client, /combobox "基准版本（恢复来源）"[^\n]*ref=(e\d+)/);
  orca('select', '--page', client, '--element', '@' + ref, '--value', '2');
  checks.push({ name: 'marketing-persisted-revision-four-and-real-version-comparison', status: 'PASS' });
  await capture('marketing-compare', client, '[aria-label="营销文案版本比较与恢复"]');
  stage = 'questions';
  orca('goto', '--page', client, '--url', 'http://127.0.0.1:4775/ai-itrade/business-questions');
  orca('wait', '--page', client, '--selector', 'section[aria-label="本人的问数历史"] li button');
  enter(client, find(client, /button "近七天业务处理记录概览 已完成[^\n]*ref=(e\d+)/));
  orca('wait', '--page', client, '--text', '保存时的事实数量');
  checks.push({ name: 'question-native-persisted-history-and-source-read', status: 'PASS' });
  await capture('business-questions', client, '[aria-label="问数详情"]');
  const result = { status: 'PASS', sourceSha, clean: !dirty, stage: 'complete', checks, shots, synthetic: true,
    inferenceCalls: 0, observedAt: new Date().toISOString() };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B10-native-capture.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', sourceSha, clean: !dirty, shots: shots.length, inferenceCalls: 0 }));
} catch (error) {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B10-native-capture.json'), JSON.stringify({ status: 'FAIL', sourceSha, clean: !dirty, stage, checks, shots }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
}
