// Root only, synthetic credentials passed to native fields over stdin; never logged or stored here.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { browser } from './b22-browser-tools.mjs';
import { readSyntheticCredentials } from './test-seed.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const page = '8732d447-a655-4cf5-9b0f-3a6863128e73', b = browser(page), actor = readSyntheticCredentials().clients[0];
b.cli(['goto', '--page', page, '--url', 'http://127.0.0.1:4775/ai-itrade/lakehouse']);
b.cli(['wait', '--page', page, '--selector', '[data-itrade-shell], a[href*="login"]', '--timeout', '15000']);
b.cli(['viewport', '--page', page, '--width', '1440', '--height', '1040']);
if (b.evaluate('!!document.querySelector("[data-itrade-shell] header")')) { b.activate(/账号：合成测试管理员/); b.activate(/退出登录/); }
const loginLink = b.control('link', '使用 AIJ 账号登录');
b.cli(['click', '--page', page, '--element', loginLink.ref, '--expect-url', loginLink.url]);
b.cli(['wait', '--page', page, '--selector', 'input[type=email]', '--timeout', '15000']);
b.fill('邮箱地址', actor.email); b.fill('密码', actor.password); b.activate('登录');
b.cli(['wait', '--page', page, '--selector', '[data-itrade-shell]', '--timeout', '15000']);
b.cli(['goto', '--page', page, '--url', 'http://127.0.0.1:4775/ai-itrade/lakehouse?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75']);
b.wait('10 / 12 条参检记录通过');
b.activate('当前企业：青川国际贸易（纯合成企业A）');
assert.ok(b.evaluate('[...document.querySelectorAll("select")].some(e=>e.getClientRects().length)'));
b.cli(['keypress', '--page', page, '--key', 'Escape']);
const previous = JSON.parse(readFileSync('.artifacts/itrade-test/B24-native.json', 'utf8'));
previous.actualLogoutAndEmailLogin = true; previous.savedRepairRecoveredAfterRelogin = true; previous.originalScopePickerAvailable = true;
writeFileSync('.artifacts/itrade-test/B24-native.json', JSON.stringify(previous, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'PASS', realLogoutLogin: true, savedRepairRecovered: true, originalScopePickerAvailable: true, credentialsReported: false }));
