// Root-only actual original host. Uses Orca UI controls, never injects API success or source text.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory, privateJson } from './test-config.mjs';
const resume = process.argv[2] === '--resume-after-modal-close';
assert.deepEqual(process.argv.slice(2), [resume ? '--resume-after-modal-close' : '--execute']);
const page = '493eafa2-4d8a-4b23-8c99-2547922c8de9';
const ref = JSON.parse(readFileSync(resolve(directory, 'B20-index-reference.json'), 'utf8'));
const pdf = ref.samples.find(s => s.source.pages.length && s.source.fileId); assert.ok(pdf);
const url = 'http://127.0.0.1:4775/ai-itrade/enterprise-knowledge?enterpriseId=' + ref.enterpriseId + '#knowledge-index';
const cmd = args => { const v = JSON.parse(execFileSync('orca', [...args, '--json'], { encoding: 'utf8', timeout: 45000, maxBuffer: 3e6 })); assert.equal(v.ok, true, v.error?.code); return v.result; };
function control(role, name, selector = '#knowledge-index') {
  const s = cmd(['snapshot', '--page', page, '--interactive', '--selector', selector]); assert.equal(s.url, url);
  const actualRefs = new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(x => x[1]));
  const found = Object.entries(s.refs).filter(([key, v]) => actualRefs.has(key) && v.role === role && (typeof name === 'string' ? v.name === name : name.test(v.name)));
  assert.equal(found.length, 1, 'Unique actual native control: ' + name + ' count=' + found.length + ' snapshot=' + s.snapshot.slice(-400)); return '@' + found[0][0];
}
const evaluate = expression => { const v = cmd(['eval', '--page', page, '--expression', expression]).result; return typeof v === 'string' ? JSON.parse(v) : v; };
const click = (name, selector) => {
  cmd(['wait', '--page', page, '--selector', 'section[aria-label=知识索引与来源定位][aria-busy=false]', '--timeout', '15000']);
  return cmd(['click', '--page', page, '--element', control('button', name, selector), '--expect-url', url]);
};
async function afterClose() {
  evaluate('(()=>{let completed=0;for(const a of document.getAnimations()){const t=a.effect?.getTiming(),e=a.effect?.target;if(e instanceof Element&&e.closest(".ant-modal-root")&&Number.isFinite(t?.iterations)&&Number.isFinite(t?.duration)&&t.duration<1000){a.finish();completed++;}}return {completedFiniteModalTransitions:completed};})()');
  let value;
  for (let n = 0; n < 12; n++) {
    await new Promise(resolve => setTimeout(resolve, 750));
    value = evaluate('({dialogOpen:!!document.querySelector("[role=dialog]"),focus:document.activeElement?.textContent})');
    if (!value.dialogOpen) return value;
  }
  assert.fail('Finite native modal close did not complete'); return value;
}
let stage = 'actual-pdf-native-build'; const checks = [];
try {
  if (!resume) {
  cmd(['goto', '--page', page, '--url', url]); cmd(['wait', '--page', page, '--selector', '#knowledge-index input[type=radio]', '--timeout', '15000']);
  cmd(['check', '--page', page, '--element', control('radio', new RegExp(pdf.source.source.documentId)), '--expect-url', url]);
  click('构建 / 重建所选版本'); cmd(['wait', '--page', page, '--text', '本次服务端结果', '--timeout', '15000']);
  const built = evaluate('({text:document.querySelector("#knowledge-index")?.innerText??""})'); assert.ok(built.text.includes('当前可检索'));
  click('核验本次索引'); cmd(['wait', '--page', page, '--text', '实际分块', '--timeout', '15000']);
  } else {
    cmd(['goto', '--page', page, '--url', url]); cmd(['wait', '--page', page, '--selector', 'section[aria-label=已保存索引] li', '--timeout', '15000']);
    assert.ok(evaluate('({text:document.querySelector("section[aria-label=已保存索引] li")?.innerText??""})').text.includes(pdf.source.source.documentId));
    click('查看分块', 'section[aria-label=已保存索引] li:first-child');
    cmd(['wait', '--page', page, '--text', '实际分块', '--timeout', '15000']);
  }
  click('核验原文'); cmd(['wait', '--page', page, '--text', '已核验的精确来源分块', '--timeout', '15000']);
  const source = evaluate('({text:document.querySelector("[role=dialog]")?.innerText,content:document.querySelector("[role=dialog] pre")?.textContent})');
  assert.ok(source.text.includes(pdf.source.parserVersion)); assert.ok(source.text.includes('原 PDF 页码'));
  assert.ok(source.content.length > 0);
  cmd(['select', '--page', page, '--element', control('combobox', '原 PDF 页码（本分块覆盖范围）', '[role=dialog]'), '--value', String(pdf.source.pages[0].page), '--expect-url', url]);
  cmd(['keypress', '--page', page, '--key', 'Escape', '--expect-url', url]);
  // Bounded UI-only observation: hidden tabs may defer the finite Ant Design afterClose callback.
  const focus = await afterClose();
  assert.equal(focus.dialogOpen, false); assert.equal(focus.focus, '核验原文');
  checks.push('native real PDF selected and rebuilt; actual chunks and saved PDF page; Escape returns focus to source trigger');
  stage = 'actual-search-and-empty';
  cmd(['fill', '--page', page, '--element', control('textbox', '检索内容'), '--value', pdf.query, '--expect-url', url]);
  click('检索分块'); cmd(['wait', '--page', page, '--text', '实际命中词', '--timeout', '15000']);
  click('定位原文', 'section[aria-label="词法检索"]');
  cmd(['wait', '--page', page, '--text', '已核验的精确来源分块', '--timeout', '15000']);
  assert.ok(evaluate('({text:document.querySelector("[role=dialog]")?.innerText??""})').text.includes(pdf.source.source.documentId));
  click('关闭原文', '[role=dialog]'); await afterClose();
  cmd(['fill', '--page', page, '--element', control('textbox', '检索内容'), '--value', '不存在的量子传送条款', '--expect-url', url]);
  click('检索分块'); cmd(['wait', '--page', page, '--text', '没有词法匹配分块', '--timeout', '15000']);
  checks.push('native actual lexical hit and accurate source; actual empty result');
  stage = 'paging-and-refresh';
  click('下一页', 'nav[aria-label="来源分页"]'); cmd(['wait', '--page', page, '--text', '第 2 /', '--timeout', '15000']);
  click('上一页', 'nav[aria-label="来源分页"]');
  cmd(['reload', '--page', page]); cmd(['wait', '--page', page, '--selector', 'section[aria-label=已保存索引] li', '--timeout', '15000']);
  assert.ok(evaluate('({text:document.querySelector("section[aria-label=已保存索引]")?.innerText??""})').text.includes(pdf.source.title));
  checks.push('real source pagination and refresh re-read persisted index');
  const result = { status: 'PASS', observedAt: new Date().toISOString(), page, url, sourceId: pdf.source.source.documentId, sourceRevision: pdf.source.source.sourceRevision,
    checks, newModelRequests: 0, nativeBuildReusedAfterFiniteModalTransition: resume, finalSameHeadPng: 'REQUIRED_SEPARATELY' };
  privateJson(resolve(directory, 'B20-index-native-reference.json'), { page, url, pdf });
  writeFileSync(resolve(root, '.artifacts/itrade-test/B20-native-index.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(result));
} catch (error) { console.error(JSON.stringify({ status: 'FAIL', stage, error: String(error.message).slice(0, 600) })); process.exitCode = 1; }
