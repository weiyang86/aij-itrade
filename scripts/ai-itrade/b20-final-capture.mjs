// Root-only, clean committed host; fresh isolated-profile pages, no model or business mutation.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, privateJson } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(), '');
const runtime = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/runtime.json'), 'utf8')); assert.equal(runtime.sourceSha, sha);
const ready = await fetch(runtime.apiUrl + '/ready').then(r => r.json()); assert.equal(ready.data.reason, 'READY');
const ref = JSON.parse(readFileSync(resolve(directory, 'B20-plan-final-reference.json'), 'utf8'));
const pdf = JSON.parse(readFileSync(resolve(directory, 'B20-index-reference.json'), 'utf8')).samples.find(s => s.source.pages.length && s.source.fileId);
const profile = '8de0bcee-449a-4f57-ace4-06a40da07cc5', indexUrl = 'http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId=' + ref.enterpriseId + '#knowledge-index';
const cmd = args => { const v = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 4e6, stdio: ['pipe', 'pipe', 'pipe'] })); assert.equal(v.ok, true, v.error?.code); return v.result; };
const pagesPath = resolve(directory, 'B20-final-pages.json');
const pages = existsSync(pagesPath) ? JSON.parse(readFileSync(pagesPath, 'utf8')) : {};
for (const kind of ['index', 'plan']) if (!pages[kind]) {
  // Navigate once, in the sequential acceptance loop below.
  pages[kind] = cmd(['tab', 'create', '--url', 'about:blank', '--profile', profile]).browserPageId;
  privateJson(pagesPath, pages);
}
const evaluate = (page, expression) => { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; };
function control(page, role, name, selector) {
  const s = cmd(['snapshot', '--page', page, '--interactive', ...(selector ? ['--selector', selector] : [])]);
  const used = new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(x => x[1]));
  const rows = Object.entries(s.refs).filter(([key, v]) => used.has(key) && v.role === role && v.name === name);
  assert.equal(rows.length, 1, name); return '@' + rows[0][0];
}
function click(page, name, selector) {
  // These final captures only open existing read views. Inspect the real control
  // and current inert/disabled state before DOM dispatch, without changing data
  // or triggering window-focus revalidation between focus and keypress.
  control(page, 'button', name, selector);
  const expression = '(()=>{const root=document.querySelector(' + JSON.stringify(selector) + ');const bs=[...root.querySelectorAll("button")].filter(b=>b.textContent.trim()===' + JSON.stringify(name) + ');if(bs.length!==1||bs[0].disabled||bs[0].closest("[inert]")||getComputedStyle(bs[0]).visibility!=="visible")throw Error("Read control not currently available");bs[0].click();return {actualReadControlDispatched:true};})()';
  return evaluate(page, expression);
}
function wait(page, selector) { cmd(['wait', '--page', page, '--selector', selector, '--timeout', '15000']); }
function navigate(page, url) {
  const current = evaluate(page, '({url:location.href})');
  // Same-URL activation can retain the deliberately cleared pagehide state.
  // A refresh receipt must come from a real document reload.
  cmd(current.url === url ? ['reload', '--page', page] : ['goto', '--page', page, '--url', url]);
}
const shots = [], consoles = [], recoveredBootstrap = [];
function viewReady(page, selector) {
  try { wait(page, selector); }
  catch (error) {
    const state = evaluate(page, '({text:document.querySelector("[role=alert]")?.innerText??""})');
    if (!state.text.includes('暂时无法载入工作台') || !state.text.includes('服务未配置或暂不可用')) throw error;
    // Exercise the ORIGINAL visible failure recovery once; do not turn an
    // unavailable first attempt into a claim of first-attempt success.
    click(page, '重新加载', '[role=alert]');
    wait(page, selector);
    recoveredBootstrap.push({ page, originalVisibleFailure: state.text, originalReadOnlyRetry: true, result: 'ACTUAL_VIEW_READY_AFTER_RETRY' });
  }
}
function scrollTo(page, selector) {
  return evaluate(page, '(()=>{const e=document.querySelector(' + JSON.stringify(selector) + ');if(!e)throw Error("Missing actual capture region");e.scrollIntoView({block:"start"});let p=e.parentElement;while(p&&!(p.scrollHeight>p.clientHeight+1&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;if(p)p.scrollTop=Math.max(0,p.scrollTop-72);else window.scrollBy(0,-72);return {top:e.getBoundingClientRect().top};})()');
}
async function capture(page, width, kind, selector) {
  // Browser view actions can restore the pane size. Reapply and read back for
  // EACH PNG, including modal/detail shots, rather than only once per route.
  cmd(['viewport', '--page', page, '--width', String(width), '--height', '1000', '--scale', '1', ...(width === 390 ? ['--mobile'] : [])]);
  scrollTo(page, selector);
  const finite = evaluate(page, '(()=>{let count=0;for(const a of document.getAnimations()){const t=a.effect?.getTiming();if(Number.isFinite(t?.iterations)&&Number.isFinite(t?.duration)&&t.duration<1000){a.finish();count++;}}return {finishedFiniteTransitions:count};})()');
  await new Promise(resolve => setTimeout(resolve, 500));
  const view = evaluate(page, '({width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,devicePixelRatio,alerts:[...document.querySelectorAll("[role=alert]")].map(e=>e.innerText).filter(Boolean),fonts:document.fonts.status})');
  assert.equal(view.width, width); assert.equal(view.fonts, 'loaded'); assert.deepEqual(view.alerts, []);
  const file = cmd(['screenshot', '--page', page]).path, target = resolve(root, '.artifacts/itrade-test/B20-' + kind + '-' + width + '.png');
  copyFileSync(file, target); const png = readFileSync(target);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  shots.push({ kind, sourceSha: sha, page, path: target, cssViewport: view, png: { width: png.readUInt32BE(16), height: png.readUInt32BE(20) },
    method: { scrollOnly: true, finiteTransitions: finite.finishedFiniteTransitions, infiniteAnimationsNotAwaited: true }, visuallyReviewed: false });
}
for (const width of [1440, 390]) {
  const p = pages.index; navigate(p, indexUrl); viewReady(p, 'section[aria-label=已保存索引] li');
  cmd(['viewport', '--page', p, '--width', String(width), '--height', '1000', '--scale', '1', ...(width === 390 ? ['--mobile'] : [])]);
  await capture(p, width, 'index', 'section[aria-label=知识索引与来源定位]');
  const first = evaluate(p, '({text:document.querySelector("section[aria-label=已保存索引] li")?.innerText})').text;
  assert.ok(first.includes(pdf.source.source.documentId));
  click(p, '查看分块', 'section[aria-label=已保存索引] li:first-child'); wait(p, 'section[aria-label=索引实际分块] button');
  click(p, '核验原文', 'section[aria-label=索引实际分块]'); wait(p, '[role=dialog] pre');
  assert.ok(evaluate(p, '({text:document.querySelector("[role=dialog]")?.innerText})').text.includes(pdf.source.parserVersion));
  await capture(p, width, 'index-source', '[role=dialog]');
  const m = pages.plan; navigate(m, ref.nativeUrl); viewReady(m, 'article[aria-label=方案内容与版本] textarea');
  cmd(['viewport', '--page', m, '--width', String(width), '--height', '1000', '--scale', '1', ...(width === 390 ? ['--mobile'] : [])]);
  assert.ok(evaluate(m, '({text:document.querySelector("article[aria-label=方案内容与版本]")?.innerText})').text.includes('方案版本 ' + ref.latestRevision));
  await capture(m, width, 'plan', 'section[aria-label=营销洞察方案工作台]');
  await capture(m, width, 'plan-version', 'article[aria-label=方案内容与版本]');
}
for (const [kind, page] of Object.entries(pages)) {
  const console = cmd(['console', '--page', page, '--limit', '100']);
  consoles.push({ kind, page, ...console, errorCount: console.entries.filter(e => ['error', 'warn', 'warning'].includes(e.level)).length });
}
assert.equal(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(), '');
const result = { status: 'CAPTURED_PENDING_VISUAL_REVIEW', sourceSha: sha, pages, shots, consoles, ready, recoveredBootstrap, generatedAt: new Date().toISOString(),
  originalProfile: profile, noModelRequests: true, instruction: 'Root must open every PNG, inspect contents/layout and console before setting PASS.' };
writeFileSync(resolve(root, '.artifacts/itrade-test/B20-screenshots.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: result.status, sourceSha: sha, shots: shots.map(s => ({ kind: s.kind, path: s.path, width: s.cssViewport.width, png: s.png })) }));
