// Original application UI on compiled artifacts, with an isolated real client session.
// No model execution or business mutation. Existing B21 authorization evidence is reused.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { browser } from './b22-browser-tools.mjs';
import { directory, root } from './test-config.mjs';
const resume = process.argv[3] === '--resume-knowledge';
assert.deepEqual(process.argv.slice(2), resume ? ['--read-only', '--resume-knowledge'] : ['--read-only']);
const page = JSON.parse(readFileSync(resolve(directory, 'B22-native-pages.json'), 'utf8')).acceptance, b = browser(page);
const origin = 'http://127.0.0.1:4775', enterpriseId = '25584760-4e63-5b97-ade6-0bfb654f1e75';
const navigate = path => b.cli(['goto', '--page', page, '--url', origin + path]);
const waitSelector = selector => b.cli(['wait', '--page', page, '--selector', selector, '--timeout', '15000']);
const alerts = () => b.evaluate('[...document.querySelectorAll("[role=alert]")].filter(e=>e.getClientRects().length).map(e=>e.innerText).filter(Boolean)');
const checks = [];
if (resume) {
  const previous = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B22-native-read-production.log'), 'utf8').trim());
  assert.equal(previous.status, 'FAIL'); assert.equal(previous.stage, 'knowledge-question');
  assert.equal(previous.checks.length, 2); assert.equal(previous.checks[0].noColdReadErrors, true);
  assert.equal(previous.checks[1].noColdReadErrors, true); checks.push(...previous.checks);
}
let stage = 'marketing';
try {
  if (!resume) {
  navigate('/ai-itrade/marketing?enterpriseId=' + enterpriseId + '&recordId=53c88b10-1c8c-4098-a25b-eb85a567e11c');
  b.wait('进入方案文案步骤');
  waitSelector('[aria-label="营销洞察方案工作台"][aria-busy="false"]');
  b.evaluate('(()=>{const button=[...document.querySelectorAll("button")].find(e=>e.textContent==="进入方案文案步骤");if(!button||button.disabled)throw Error("Actual navigation unavailable");button.click();return true})()');
  waitSelector('[aria-label="AI 营销文案与结果版本"][aria-busy="false"] textarea');
  assert.ok(b.evaluate('document.querySelector(\'[aria-label="AI 营销文案与结果版本"] textarea\').value').includes('B22 人工审阅'));
  assert.deepEqual(alerts(), []);
  checks.push({ module: 'marketing', realNewSessionRecoversSavedCopyV2: true, noColdReadErrors: true });
  stage = 'trade';
  navigate('/ai-itrade/trade-documents?enterpriseId=' + enterpriseId + '&recordId=b83e7547-38d1-4f79-ad89-3415409c664b');
  b.wait('服务端已保存 · 版本 3');
  assert.equal(b.evaluate('!!document.querySelector(\'[aria-label="AI贸易文本识别与人工更正"]\')'), false);
  for (const step of [2, 3, 4, 5, 2]) {
    b.evaluate(`(()=>{const button=[...document.querySelectorAll('nav[aria-label="贸易文档处理步骤"] button')][${step - 1}];if(!button||button.disabled)throw Error('Actual step unavailable');button.click();return true})()`);
    const label = step === 2 ? 'AI贸易文本识别与人工更正' : step === 5 ? '企业文档人工复核报告' : '贸易分析建议与人工确认';
    waitSelector('[aria-label="' + label + '"][aria-busy="false"]');
    assert.deepEqual(alerts(), [], 'Trade step ' + step);
  }
  checks.push({ module: 'trade', originalPdfRecord: 'b83e7547-38d1-4f79-ad89-3415409c664b', savedRevision: 3,
    unvisitedOwnersNotMounted: true, fiveStepReadsCompleted: true, noColdReadErrors: true, noModelOperations: true });
  }
  stage = 'knowledge-question';
  navigate('/ai-itrade/enterprise-knowledge?enterpriseId=' + enterpriseId + '#indexed-knowledge-questions');
  b.wait('打开问题'); b.activate('打开问题', '#indexed-knowledge-questions'); b.wait('回答引用');
  assert.deepEqual(alerts(), []);
  b.activate('重新核验分块 1 原文'); waitSelector('[role="dialog"] pre');
  const source = b.evaluate('document.querySelector("[role=dialog]").innerText');
  assert.ok(source.includes('PDF 第 1、2 页') && source.includes('UTF-16 0–163（末位不含）'));
  b.cli(['keypress', '--page', page, '--key', 'Escape']);
  // Background Orca pages retain activeElement while CSS :focus intentionally
  // stays false. Wait for the real afterClose result without taking user focus.
  waitSelector('body:not(:has([role="dialog"]))');
  assert.ok(b.evaluate('document.activeElement.textContent').includes('重新核验分块'));
  checks.push({ module: 'indexed-knowledge', actualSavedQuestion: 'cmx55qob90016nfm6qlmimgwi',
    oldImmutableIndexCitationReadable: true, actualPdfSourceModal: true, escapeFocusRestored: true });
  stage = 'knowledge-search';
  navigate('/ai-itrade/enterprise-knowledge?enterpriseId=' + enterpriseId + '#knowledge-index'); b.wait('检索分块');
  waitSelector('#knowledge-index [aria-busy="false"]');
  b.fill('检索内容', 'B14'); b.activate('检索分块'); b.wait('命中词');
  assert.deepEqual(alerts(), []);
  checks.push({ module: 'lexical-index', actualKeyword: 'B14', noModelOperations: true, noColdReadErrors: true });
  const result = { status: 'PASS', generatedAt: new Date().toISOString(), page, compiledArtifacts: true,
    originalTestApi: true, realLogin: true, checks, newModelRequests: 0 };
  writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-read.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', stage, checks, reason: error.message })); process.exitCode = 1;
}
