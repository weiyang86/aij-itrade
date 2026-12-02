// Root only: one explicitly budgeted real request from the original visible question form.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { browser } from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute-one']);
const budget = JSON.parse(readFileSync('.artifacts/itrade-test/B23-model-accounting.json', 'utf8'));
assert.equal(budget.nextRequestFits, true); assert.ok(budget.newModelRequests < 2);
const path = '.artifacts/itrade-test/B23-native-question.json';
const page = 'a97679c8-e55a-44a9-857f-f2eea0d0a284', b = browser(page);
const query = 'Warranty 保修期是什么？仅依据合成资料回答。';
const options = b.evaluate('[...document.querySelectorAll("#indexed-knowledge-index option")].map(e=>({value:e.value,text:e.textContent}))');
const index = options.find(row => row.text === '合成 contract PDF · 私有资料 V1 · 索引 V5'); assert.ok(index);
b.select('选择可查询资料', index.value); b.fill('知识问题', query);
// Persist intent before the paid action. Never rerun this script to repeat an uncertain request.
writeFileSync(path, JSON.stringify({ status: 'START_REQUESTED', query, indexId: index.value, at: new Date().toISOString() }), { mode: 0o600 });
b.activate('提交分块问答');
b.wait('刷新同一问题');
const text = b.evaluate('document.querySelector("[data-knowledge-result]").innerText');
assert.ok(text.includes(query));
writeFileSync(path, JSON.stringify({ status: 'SUBMITTED', query, indexId: index.value, actualNativeForm: true,
  resultText: text, at: new Date().toISOString(), noAutomaticReplay: true }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'SUBMITTED', actualNativeForm: true, indexId: index.value, noAutomaticReplay: true }));
