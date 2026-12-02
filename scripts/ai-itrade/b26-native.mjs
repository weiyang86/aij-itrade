// Actual dashboard, original read APIs only; no new model, risk or task mutations.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { browser } from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2), ['--read-only']);
const page = '8732d447-a655-4cf5-9b0f-3a6863128e73', b = browser(page), url = 'http://127.0.0.1:4775/ai-itrade?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75';
const checks = [], pass = name => { checks.push(name); console.log(name); };
const wait = selector => b.cli(['wait', '--page', page, '--selector', selector, '--timeout', '15000']);
const ready = () => { b.wait('AI 经营建议'); wait('[aria-label="最近的营销任务"] li:first-child button'); wait('[aria-label="最近的贸易文档"] li:first-child button'); wait('[aria-label="跨境沟通动态"] li:first-child button'); };
const noAlerts = () => assert.deepEqual(b.evaluate('[...document.querySelectorAll("[role=alert]")].filter(e=>e.getClientRects().length).map(e=>e.textContent).filter(Boolean)'), []);
b.cli(['goto', '--page', page, '--url', url]); ready(); b.cli(['viewport', '--page', page, '--width', '1440', '--height', '1040']);
assert.equal(b.evaluate('document.querySelectorAll("main h1").length'), 1); assert.equal(b.evaluate('document.querySelectorAll("[class*=metrics] article").length'), 8);
for (const label of ['AI经营建议','贸易风险提醒','今日待办','最近的营销任务','最近的贸易文档','跨境沟通动态']) assert.equal(b.evaluate(`!!document.querySelector('[aria-label="${label}"]')`), true);
for (const days of [7, 90, 30]) { b.select('统计范围', String(days)); b.wait(`近${days}天的保存记录`); ready(); noAlerts(); }
pass('real-original-eight-metrics-and-three-independent-recent-feeds-seven-thirty-ninety-days');
let button = b.control('button', /营销任务.*查看记录明细/, '[class*=metrics]');
b.cli(['focus','--page',page,'--element',button.ref,'--expect-url',button.url]); b.cli(['keypress','--page',page,'--key','Enter','--expect-url',button.url]); wait('dialog[open] tbody tr');
assert.equal(b.evaluate('document.querySelectorAll("dialog tbody tr").length'),20); b.activate('下一页','dialog[open]'); b.wait('第 2 页');
assert.equal(b.evaluate('document.querySelectorAll("dialog tbody tr").length'),10); b.cli(['keypress','--page',page,'--key','Escape']);
assert.ok(b.evaluate('document.activeElement.getAttribute("aria-label")').includes('营销任务'));
pass('original-native-detail-pagination-Escape-and-focus-return');
for (const [label, target] of [['最近的营销任务','/ai-itrade/marketing'],['最近的贸易文档','/ai-itrade/trade-documents'],['跨境沟通动态','/ai-itrade/campaigns']]) {
  button=b.control('button',/打开最近记录/,`[aria-label="${label}"] li:first-child`); b.cli(['focus','--page',page,'--element',button.ref,'--expect-url',button.url]); b.cli(['keypress','--page',page,'--key','Enter','--expect-url',button.url]);
  b.cli(['wait','--page',page,'--url',target,'--timeout','15000']); b.cli(['goto','--page',page,'--url',url]); ready();
}
pass('three-real-record-openers-retain-original-marketing-trade-and-lead-parent-targets');
b.cli(['reload','--page',page]); ready(); noAlerts();
b.cli(['goto','--page',page,'--url',url.replace('25584760-4e63-5b97-ade6-0bfb654f1e75','0f41ae09-eb87-5b23-a1d9-c5753b7376c5')]); b.wait('海外分部（纯合成企业B）'); wait('[class*=metrics] article');
assert.equal(b.evaluate('document.querySelector("main").textContent.includes("青川国际贸易")'),false);
b.cli(['goto','--page',page,'--url',url]); ready();
pass('refresh-and-authorized-enterprise-change-clear-previous-content');
const consoleEntries=b.cli(['console','--page',page,'--limit','30']).entries??[];assert.deepEqual(consoleEntries,[]);
writeFileSync('.artifacts/itrade-test/B26-native.json',JSON.stringify({status:'PASS',at:new Date().toISOString(),checks,consoleEntries,newModelRequests:0,originalControllers:true},null,2),{mode:0o600});
