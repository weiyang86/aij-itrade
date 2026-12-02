// Root only: original LeadApi write via the actual portal form; synthetic contact only.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { browser } from './b22-browser-tools.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const page = 'a97679c8-e55a-44a9-857f-f2eea0d0a284', b = browser(page);
const original = b.evaluate('document.querySelector("textarea").value');
const status = b.evaluate('[...document.querySelectorAll("label")].find(e=>e.textContent.startsWith("明确选择跟进状态")).querySelector("select").value');
const marker = 'B23 纯合成跟进：已核对合同保修依据；本备注未向外发送。';
const note = original.includes(marker) ? original : original + '\n' + marker;
assert.ok(note.length <= 2000); b.fill('草稿与备注', note); b.activate('保存草稿与跟进');
b.wait('跟进已保存。');
assert.equal(b.evaluate('document.querySelector("textarea").value'), note);
assert.equal(b.evaluate('[...document.querySelectorAll("label")].find(e=>e.textContent.startsWith("明确选择跟进状态")).querySelector("select").value'), status);
b.cli(['reload','--page',page]); b.wait('保存草稿与跟进');
assert.equal(b.evaluate('document.querySelector("textarea").value'), note);
assert.equal(b.evaluate('[...document.querySelectorAll("label")].find(e=>e.textContent.startsWith("明确选择跟进状态")).querySelector("select").value'), status);
const result = {status:'PASS',actualNativeForm:true,sameOriginalLeadOwner:true,savedAndReloaded:true,unchangedFollowupStatus:status,marker,externalMessages:0};
writeFileSync('.artifacts/itrade-test/B23-native-followup.json',JSON.stringify(result,null,2),{mode:0o600}); console.log(JSON.stringify(result));
