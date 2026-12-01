// Root-only real browser interactions. Credentials stay in original private owner and stdin.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, loadTestState } from './test-config.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']); loadTestState();
const page = '644038ce-6df6-45b1-b34b-dc7025408180';
const reference = JSON.parse(readFileSync(resolve(directory, 'B19-corrections-reference.json'), 'utf8'));
const enterpriseId = reference.input.enterpriseId;
const base = 'http://127.0.0.1:4775/ai-itrade/industry-catalog?enterpriseId=' + enterpriseId;
const expectedUrl = base + '&correctionRowId=' + reference.unresolvedRowId;
const code = 'b19-native-' + Date.now().toString(36), title = 'B19 合成页面修正';
const content = 'B19 合成贸易经营资料。实际页面填写、人工确认与准确来源，未调用模型。';
let stage = 'original-batch';
const cmd = (args, input) => {
  const raw = execFileSync('orca', [...args, '--json'], { encoding: 'utf8', input, timeout: 45000, maxBuffer: 5e6, stdio: ['pipe', 'pipe', 'pipe'] });
  const value = JSON.parse(raw); assert.equal(value.ok, true, value.error?.code); return value.result;
};
const snapshot = () => cmd(['snapshot', '--page', page, '--interactive']);
function ref(role, name) { const found = Object.entries(snapshot().refs).find(([, v]) => v.role === role && (typeof name === 'string' ? v.name === name : name.test(v.name))); assert.ok(found, 'Missing native control'); return '@' + found[0]; }
const click = (role, name) => cmd(['click', '--page', page, '--element', ref(role, name)]);
const fill = (name, value) => cmd(['fill', '--page', page, '--element', ref('textbox', name), '--value-stdin'], value);
const wait = text => cmd(['wait', '--page', page, '--text', text, '--timeout', '15000']);
const go = url => cmd(['goto', '--page', page, '--url', url]);
function evaluate(expression) { const result = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof result === 'string' ? JSON.parse(result) : result; }
function login() {
  go('http://127.0.0.1:4775/ai-itrade/login'); wait('邮箱地址');
  const account = readSyntheticCredentials().clients[0];
  fill('邮箱地址', account.email); fill('密码', account.password); click('button', /^登录/); wait('当前企业');
}
function confirm() { click('button', '确认修正并导入'); wait('确认提交本次修正'); click('button', '确认提交'); }
try {
  go(base); wait('行业主题样例资料目录');
  if (!Object.values(snapshot().refs).some(r => r.role === 'button' && r.name.startsWith('账号：'))) { login(); go(base); wait('行业主题样例资料目录'); }
  wait(reference.batchId);
  const list = evaluate(`({text:document.querySelector('section[aria-label="本人导入批次"] li')?.innerText})`);
  assert.ok(list.text?.includes(reference.batchId), 'Latest batch must be actual HTTP fixture');
  click('button', '查看逐行结果'); cmd(['wait', '--page', page, '--selector', 'section[aria-label="批次逐行结果"]', '--timeout', '15000']);
  const buttons = [...snapshot().snapshot.matchAll(/button "修正失败行"[^\n]*ref=(e\d+)/g)];
  assert.equal(buttons.length, 7); cmd(['click', '--page', page, '--element', '@' + buttons.at(-1)[1]]);
  wait('尚未提交修正尝试'); assert.equal(new URL(snapshot().url).searchParams.get('correctionRowId'), reference.unresolvedRowId);
  stage = 'failed-input-preserved'; fill('修正资料编号', 'BAD CODE'); fill('修正资料标题', title); fill('修正资料正文', content);
  cmd(['focus', '--page', page, '--element', ref('button', '确认修正并导入')]); cmd(['keypress', '--page', page, '--key', 'Enter']);
  wait('确认提交本次修正'); click('button', '确认提交'); wait('字段校验未通过，已记录本次尝试。');
  const preserved = evaluate(`({title:document.querySelector('input[aria-label="修正资料标题"]')?.value,content:document.querySelector('textarea[aria-label="修正资料正文"]')?.value})`);
  assert.equal(preserved.title, title); assert.equal(preserved.content, content);
  stage = 'real-success-and-source'; fill('修正资料编号', code); confirm(); wait('修正已保存，原批次与失败行保持原样。');
  click('button', '查看本次准确来源'); wait(title);
  assert.equal(evaluate('({text:document.querySelector("[role=dialog] pre")?.textContent})').text, content); click('button', '关闭原文');
  stage = 'refresh'; cmd(['reload', '--page', page]); wait('已修正完成');
  assert.equal(snapshot().url, expectedUrl);
  stage = 'native-relogin'; click('button', /^账号：/); click('button', '切换账号 / 退出登录'); wait('使用 AIJ 账号登录');
  login(); go(expectedUrl); wait('已修正完成'); click('button', '查看本次准确来源'); wait(title);
  assert.equal(evaluate('({text:document.querySelector("[role=dialog] pre")?.textContent})').text, content); click('button', '关闭原文');
  const result = { status: 'PASS', realUi: true, page, url: expectedUrl, rowId: reference.unresolvedRowId,
    refresh: true, relogin: true, keyboard: true, failedInputPreserved: true, explicitConfirmation: true,
    originalBatchPreserved: true, accurateSavedSource: true, modelRequests: 0, finalSameHeadScreenshots: 'SEPARATE_REQUIRED' };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B19-native.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
} catch (error) {
  const result = { status: 'FAIL', stage, reason: error.name, detail: String(error.message).split('\n')[0].slice(0, 140), page, modelRequests: 0 };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B19-native-failure.json'), JSON.stringify(result, null, 2) + '\n');
  console.error(JSON.stringify(result)); process.exitCode = 1;
}
