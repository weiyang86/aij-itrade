// Real stale editor versus concurrent original-owner save, real relogin and historical export. No inference.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), ref = JSON.parse(readFileSync(resolve(h.directory, 'B20-plan-final-reference.json'), 'utf8'));
const page = 'c6ab103d-976d-45fb-bbcb-17433e60e9a3', url = ref.nativeUrl;
const cmd = (args, input) => { const v = JSON.parse(execFileSync('orca', [...args, '--json'], { input, encoding: 'utf8', timeout: 45000, maxBuffer: 3e6, stdio: ['pipe', 'pipe', 'pipe'] })); assert.equal(v.ok, true, v.error?.code); return v.result; };
function control(role, name) { const s = cmd(['snapshot', '--page', page, '--interactive']); assert.equal(s.url, url);
  const found = Object.entries(s.refs).filter(([, v]) => v.role === role && (typeof name === 'string' ? v.name === name : name.test(v.name)));
  assert.equal(found.length, 1, 'Native control ' + name); return '@' + found[0][0]; }
const click = (name) => cmd(['click', '--page', page, '--element', control('button', name), '--expect-url', url]);
const wait = text => cmd(['wait', '--page', page, '--text', text, '--timeout', '15000']);
const evaluate = expression => { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; };
let stage = 'native-current-version'; const checks = [];
try {
  cmd(['goto', '--page', page, '--url', url]); cmd(['wait', '--page', page, '--selector', 'article[aria-label=方案内容与版本] textarea', '--timeout', '15000']);
  assert.ok(evaluate('({text:document.querySelector("article[aria-label=方案内容与版本]")?.innerText??""})').text.includes('方案版本 3'));
  const content = structuredClone(ref.latest.versions[0].content); content.nextSteps[0] = 'B20 合成并发编辑：保存当前版本后再次人工核实来源和交期。';
  const saved = (await h.client(0, 'native_concurrent_original_save', '/client/plugins/ai-itrade/marketing-tasks/' + ref.recordId + '/plans/' + ref.planId + '/versions', 201,
    { method: 'POST', body: { enterpriseId: ref.enterpriseId, expectedRevision: 3, content } })).data;
  assert.equal(saved.plan.resultRevision, 4);
  stage = 'native-conflict-preserves-input';
  const pending = 'B20 未保存的冲突审阅输入，需保留后再核对服务器版本。';
  cmd(['fill', '--page', page, '--element', control('textbox', '事实 1 的表述'), '--value', pending, '--expect-url', url]);
  click('保存审阅为新方案版本'); wait('任务、来源或方案版本已变化');
  assert.equal(evaluate('({value:document.querySelector("article[aria-label=方案内容与版本] textarea")?.value})').value, pending);
  checks.push('real concurrent save creates v4; native stale v3 receives409 and preserves exact unsaved input');
  stage = 'native-refresh-old-version-export';
  cmd(['reload', '--page', page]); cmd(['wait', '--page', page, '--selector', 'article[aria-label=方案内容与版本] textarea', '--timeout', '15000']);
  assert.ok(evaluate('({text:document.querySelector("article[aria-label=方案内容与版本]")?.innerText??""})').text.includes('方案版本 4'));
  cmd(['select', '--page', page, '--element', control('combobox', '查看已保存方案版本'), '--value', '1', '--expect-url', url]);
  const download = click('导出选定保存版本 JSON');
  assert.ok(download.effects?.downloads?.some(d => d.filename.endsWith('-r1.json')));
  checks.push('refresh reads persisted v4; native selects original generated v1 and downloads that exact saved version');
  stage = 'native-original-relogin';
  const login = JSON.parse(execFileSync(process.execPath, ['scripts/ai-itrade/b13-native-login.mjs', page, '0'], { encoding: 'utf8', timeout: 60000 }));
  assert.equal(login.status, 'PASS');
  cmd(['goto', '--page', page, '--url', url]); cmd(['wait', '--page', page, '--selector', 'article[aria-label=方案内容与版本] textarea', '--timeout', '15000']);
  assert.ok(evaluate('({text:document.querySelector("article[aria-label=方案内容与版本]")?.innerText??""})').text.includes('方案版本 4'));
  checks.push('actual original UI logout and email/password login re-read same v4 and original history, no injected session');
  h.persist('B20-plan-final-reference.json', { ...ref, latest: saved, latestRevision: 4 });
  const result = { status: 'PASS', page, url, planId: ref.planId, checks, nativeHistoricalDownload: download.effects.downloads,
    requests: h.requests, newModelRequests: 0, finalSameHeadScreenshots: 'REQUIRED_SEPARATELY' };
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B20-native-recovery.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', checks, newModelRequests: 0 }));
} catch (error) { console.error(JSON.stringify({ status: 'FAIL', stage, error: String(error.message).slice(0, 200) })); process.exitCode = 1; }
