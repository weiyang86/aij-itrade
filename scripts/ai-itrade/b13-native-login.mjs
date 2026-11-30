// Root-only Orca native form driver. Secrets enter stdin; no API, cookie injection or worker configuration.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readSyntheticCredentials } from './test-seed.mjs';
const [page, indexText] = process.argv.slice(2), index = Number(indexText);
assert.match(page, /^[a-f0-9-]{36}$/); assert.ok(Number.isInteger(index) && index >= 0 && index <= 2);
const account = readSyntheticCredentials().clients[index], loginUrl = 'http://127.0.0.1:4775/ai-itrade/login';
let stage = 'surface';
function cli(args, input) {
  const result = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', input, timeout: 30000, maxBuffer: 2 ** 20, stdio: ['pipe', 'pipe', 'pipe'] }));
  assert.equal(result.ok, true); return result.result;
}
const snapshot = () => cli(['snapshot', '--page', page, '--interactive']);
function ref(state, role, name) {
  const matches = Object.entries(state.refs).filter(([, value]) => value.role === role && (name instanceof RegExp ? name.test(value.name) : value.name === name));
  assert.equal(matches.length, 1); return '@' + matches[0][0];
}
function enter(url, element) {
  cli(['focus', '--page', page, '--expect-url', url, '--element', element]);
  return cli(['keypress', '--page', page, '--expect-url', url, '--key', 'Enter']);
}
try {
  let state = snapshot(); assert.ok(state.url.startsWith('http://127.0.0.1:4775/ai-itrade'));
  if (Object.values(state.refs).some(value => value.role === 'button' && /^账号：/.test(value.name))) {
    stage = 'original-logout'; enter(state.url, ref(state, 'button', /^账号：/)); state = snapshot();
    enter(state.url, ref(state, 'button', '切换账号 / 退出登录'));
  }
  stage = 'original-email-form'; cli(['goto', '--page', page, '--url', loginUrl]); state = snapshot();
  cli(['fill', '--page', page, '--expect-url', loginUrl, '--element', ref(state, 'textbox', '邮箱地址'), '--value-stdin'], account.email);
  cli(['fill', '--page', page, '--expect-url', loginUrl, '--element', ref(state, 'textbox', '密码'), '--value-stdin'], account.password);
  stage = 'real-login'; enter(loginUrl, ref(state, 'button', '登录'));
  cli(['wait', '--page', page, '--selector', 'nav[aria-label="业务导航"]']);
  const url = cli(['eval', '--page', page, '--expression', 'location.href']).result;
  assert.equal(url, 'http://127.0.0.1:4775/ai-itrade');
  console.log(JSON.stringify({ status: 'PASS', stage, actorIndex: index, originalNativeForm: true, injectedSession: false }));
} catch { console.error(JSON.stringify({ status: 'FAIL', stage })); process.exitCode = 1; }
