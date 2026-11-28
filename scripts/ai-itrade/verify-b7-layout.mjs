// Native responsive acceptance and screenshot manifest. Reuses valid synthetic session.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const { values } = loadTestState(), artifacts = resolve(root, '.artifacts/itrade-test');
const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const page = JSON.parse(readFileSync(resolve(artifacts, 'B7-business-pages.json'), 'utf8')).pages[0];
const marketing = JSON.parse(readFileSync(resolve(artifacts, 'B7-marketing-generation-http.json'), 'utf8'));
const trade = JSON.parse(readFileSync(resolve(artifacts, 'B7-trade-reports-http.json'), 'utf8'));
const screenshots = [], checks = [], directory = resolve(artifacts, 'B7-screenshots', sourceSha);
mkdirSync(directory, { recursive: true });
function cmd(args) { const x = JSON.parse(execFileSync('orca', [...args, '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })); assert.equal(x.ok, true); return x.result; }
function evaluate(expression) { const x = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof x === 'string' ? JSON.parse(x) : x; }
function wait(kind, value) { cmd(['wait', '--page', page, '--' + kind, value]); }
function control(role, text) { const x = cmd(['snapshot', '--page', page, '--interactive']).snapshot.split('\n').find(x => x.includes(role + ' "' + text) && !x.includes('[disabled')); assert.ok(x, text); return '@' + /ref=(e\d+)/.exec(x)[1]; }
function capture(module, width, position) {
  const metrics = evaluate(`(()=>{const bounded=x=>{for(let p=x.parentElement;p;p=p.parentElement){const r=p.getBoundingClientRect();if(['auto','scroll'].includes(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth&&r.left>=0&&r.right<=innerWidth+2)return true;}return false;};return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('main input,main textarea,main select,main button')].filter(x=>{const r=x.getBoundingClientRect();return r.width&&(r.right>innerWidth+2||r.left<0)&&!bounded(x);}).map(x=>x.getAttribute('aria-label')||x.textContent?.slice(0,70)),boundedScrollControls:[...document.querySelectorAll('main button')].filter(bounded).length};})()`);
  assert.ok(metrics.scrollWidth <= metrics.width + 2, module + ' document overflows: ' + JSON.stringify(metrics));
  assert.deepEqual(metrics.overflow, [], module + ' controls overflow');
  if (module === 'trade') {
    const facts = evaluate(`[...document.querySelectorAll('section[aria-label="已保存报告详情"] dl')].map(x=>({width:x.getBoundingClientRect().width,rows:[...x.children].map(y=>y.getBoundingClientRect().width)}))`);
    assert.ok(facts.length > 0); for (const fact of facts) assert.ok(fact.rows.every(width => width >= fact.width - 2), 'Report facts inherit an unrelated global column width');
    metrics.reportFacts = facts;
  }
  const shot = cmd(['screenshot', '--page', page]); const file = resolve(directory, module + '-' + width + '-' + position + '.png'); copyFileSync(shot.path, file);
  screenshots.push({ module, width, position, path: file, sourceSha }); checks.push({ module, width, position, metrics, pass: true });
}
try {
  for (const module of ['marketing', 'trade']) {
    await withTestDatabase(async () => {});
    cmd(['goto', '--page', page, '--url', values.WEB_URL + (module === 'marketing' ? '/ai-itrade/marketing' : '/ai-itrade/trade-documents')]);
    if (module === 'marketing') {
      wait('text', '已恢复服务器保存版本');
      cmd(['select', '--page', page, '--element', control('combobox', '选择任务'), '--value', marketing.generated.find(x => x.member === 0).taskId]);
      wait('selector', 'section[aria-label="AI 营销文案与结果版本"] textarea');
    } else {
      wait('selector', 'section[aria-label="企业贸易文档管理"] button:enabled');
      await withTestDatabase(async () => {}); cmd(['click', '--page', page, '--element', control('button', trade.run + '-doc-a-admin-revision-1 ')]);
      wait('text', '人工复核报告历史'); await withTestDatabase(async () => {});
      cmd(['click', '--page', page, '--element', control('button', '人工复核报告 · 源版本 1 · JSON')]);
      wait('selector', 'section[aria-label="已保存报告详情"]');
      checks.push({ module, name: 'report-restored-after-real-relogin-and-navigation', recordId: trade.documents[0].id, pass: true });
    }
    for (const width of [1440, 390]) {
      cmd(['viewport', '--page', page, '--width', String(width), '--height', '1000']);
      evaluate('(()=>{scrollTo(0,0);return {scrolled:true};})()'); capture(module, width, 'top');
      const selector = module === 'marketing' ? 'section[aria-label="AI 营销文案与结果版本"]' : 'section[aria-label="企业文档人工复核报告"]';
      evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start'});return {scrolled:true};})()`); capture(module, width, 'results');
      const label = module === 'marketing' ? '审阅文案' : '选择已保存源版本';
      cmd(['click', '--page', page, '--element', control(module === 'marketing' ? 'textbox' : 'combobox', label)]);
      cmd(['keypress', '--page', page, '--key', 'Tab']);
      assert.equal(evaluate('({valid:!!document.activeElement&&document.activeElement!==document.body})').valid, true);
      cmd(['keypress', '--page', page, '--key', 'Escape']); checks.push({ module, width, name: 'native-tab-escape-remains-operable', pass: true });
      if (module === 'trade' && width === 390) {
        const scroll = evaluate(`(()=>{const p=document.querySelector('nav[aria-label="贸易文档处理步骤"] ol');p.scrollLeft=p.scrollWidth;const last=p.querySelector('li:last-child').getBoundingClientRect();const result={scrollLeft:p.scrollLeft,lastVisible:last.right<=innerWidth+2};p.scrollLeft=0;return result;})()`);
        assert.ok(scroll.scrollLeft > 0 && scroll.lastVisible); checks.push({ module, width, name: 'bounded-step-navigation-scrolls-to-last-label', ...scroll, pass: true });
      }
    }
  }
  writeFileSync(resolve(artifacts, 'B7-layout.json'), JSON.stringify({ status: 'PASS', sourceSha, page, screenshots, checks, capturedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: 'PASS', sourceSha, screenshots: screenshots.length, checks: checks.length }));
} catch (error) {
  writeFileSync(resolve(artifacts, 'B7-layout.json'), JSON.stringify({ status: 'FAIL', sourceSha, page, screenshots, checks, reason: error.message }, null, 2) + '\n', { mode: 0o600 });
  console.error(JSON.stringify({ status: 'FAIL', reason: error.message, screenshots: screenshots.length })); process.exitCode = 1;
}
