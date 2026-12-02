// Root-only actual synthetic UI save and export. No model submission.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, directory } from './test-config.mjs';
const resume = process.argv[2] === '--resume-save';
assert.deepEqual(process.argv.slice(2), [resume ? '--resume-save' : '--execute-once']);
const page = JSON.parse(readFileSync(resolve(directory, 'B22-native-pages.json'), 'utf8')).marketing;
const cli = (args, input) => {
  const response = JSON.parse(execFileSync('orca', [...args, '--json'], { input, encoding: 'utf8', timeout: 45000, maxBuffer: 6e6 }));
  assert.equal(response.ok, true, response.error?.code); return response.result;
};
const evaluate = expression => {
  let value = cli(['eval', '--page', page, '--expression', `(async()=>({value:await eval(${JSON.stringify(expression)})}))()`]).result;
  if (typeof value === 'string') value = JSON.parse(value); return value.value;
};
const region = '[aria-label="AI 营销文案与结果版本"]';
function control(role, name) {
  const snapshot = cli(['snapshot', '--page', page, '--interactive', '--selector', region]);
  const used = new Set([...snapshot.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(match => match[1]));
  const rows = Object.entries(snapshot.refs).filter(([id, value]) => used.has(id) && value.role === role && value.name === name);
  assert.equal(rows.length, 1, name); return { ref: '@' + rows[0][0], url: snapshot.url };
}
const activate = name => {
  const current = control('button', name);
  cli(['focus', '--page', page, '--element', current.ref, '--expect-url', current.url]);
  return cli(['keypress', '--page', page, '--key', 'Enter', '--expect-url', current.url]);
};
const marker = '\n\nB22 人工审阅：仅为合成客户演示，交期与市场信息须另行核实。';
const currentText = evaluate(`document.querySelector(${JSON.stringify(region + ' textarea')}).value`);
if (resume) { assert.equal(JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B22-native-review-intent.json'), 'utf8')).page, page); assert.ok(currentText.endsWith(marker)); }
const original = resume ? currentText.slice(0, -marker.length) : currentText;
assert.ok(original.length > 30 && !original.includes('B22 人工审阅'));
const edited = original + marker;
if (!resume) {
  writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-review-intent.json'), JSON.stringify({ createdAt: new Date().toISOString(), page }), { flag: 'wx', mode: 0o600 });
  const field = control('textbox', '审阅文案');
  cli(['fill', '--page', page, '--element', field.ref, '--value-stdin', '--expect-url', field.url], edited);
}
// Original marketing task composition deliberately locks task/step replacement
// while a child editor is dirty; it must retain the editable value and save action.
assert.equal(evaluate('[...document.querySelectorAll(\'nav[aria-label="营销步骤"] button\')].every(button=>button.disabled)'), true);
assert.equal(evaluate(`document.querySelector(${JSON.stringify(region + ' textarea')}).value`), edited);
activate('保存审阅为新版本');
cli(['wait', '--page', page, '--text', '已保存服务器结果版本 2', '--timeout', '15000']);
const download = activate('导出选定结果版本 JSON');
cli(['wait', '--page', page, '--text', '已导出服务器结果版本 2', '--timeout', '15000']);
const base = 'http://127.0.0.1:4776/api/client/plugins/ai-itrade/marketing-tasks/53c88b10-1c8c-4098-a25b-eb85a567e11c/plan-generations';
const query = '?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75';
const persisted = evaluate(`(async()=>{const list=await fetch(${JSON.stringify(base + query + '&page=1&pageSize=20')},{credentials:'include',cache:'no-store'}).then(r=>r.json());const row=list.data.items[0];const r=await fetch(${JSON.stringify(base)}+'/'+row.id+${JSON.stringify(query)},{credentials:'include',cache:'no-store'});return {status:r.status,detail:(await r.json()).data}})()`);
assert.equal(persisted.status, 200);
assert.equal(persisted.detail.generation.resultRevision, 2);
assert.equal(persisted.detail.versions.find(row => row.revision === 1).text, original);
assert.equal(persisted.detail.versions.find(row => row.revision === 2).text, edited);
assert.equal(persisted.detail.planBinding.planRevision, 5);
const result = { status: 'PASS', generationId: persisted.detail.generation.id, runId: persisted.detail.generation.runId,
  planBinding: persisted.detail.planBinding, originalVersionUnchanged: true, newRevision: 2,
  dirtyEditorNavigationProtected: true, actualNativeSaveAndExport: true, downloadEffects: download.effects?.downloads ?? [],
  newModelRequestsByThisTool: 0 };
writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-copy.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
