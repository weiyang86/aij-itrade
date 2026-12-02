// Original synthetic draft + review submission; does not approve, publish or call models.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { browser } from './b22-browser-tools.mjs';
import { root, directory } from './test-config.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute-once']);
const page = JSON.parse(readFileSync(resolve(directory, 'B22-native-pages.json'), 'utf8')).marketing;
const b = browser(page), copy = JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/B22-native-copy.json'), 'utf8'));
writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-campaign-intent.json'), JSON.stringify({ page, generationId: copy.generationId, createdAt: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
b.evaluate('(()=>{const button=[...document.querySelectorAll(\'nav[aria-label="营销步骤"] button\')].find(e=>e.textContent.startsWith("4"));if(!button||button.disabled)throw Error("Stage unavailable");button.click();return true})()');
b.cli(['wait', '--page', page, '--selector', '[aria-label="服务器生成记录"] button', '--timeout', '15000']);
b.activate(new RegExp(copy.generationId), '[aria-label="服务器生成记录"]');
b.wait('服务器已保存结果版本');
b.select('服务器已保存结果版本', '2');
b.activate('将此保存版本加入草稿来源');
const sourceKey = JSON.stringify([copy.planBinding.recordId, copy.generationId, 2]);
b.select('已保存的文案结果版本', sourceKey);
b.fill('标题', 'B22 合成营销活动 · 客户演示');
b.activate('创建活动草稿', '[aria-label="活动草稿编辑"]');
b.wait('活动草稿已保存到服务器');
const campaign = b.evaluate('({text:document.querySelector(\'[aria-label="活动草稿编辑"]\').innerText})');
b.activate('独立审核', '[aria-label="活动流程步骤"]');
b.wait('已读取草稿 v1');
const campaignId = b.evaluate('document.querySelector(\'[aria-label="提交准确活动版本"] input\').value');
assert.match(campaignId, /^[a-f0-9-]{36}$/);
b.activate('提交当前草稿版本'); b.wait('已提交独立审核申请');
const text = b.evaluate('document.querySelector(\'[aria-label="活动版本独立审核"]\').innerText');
assert.ok(text.includes('B22 合成营销活动') && text.includes(campaignId));
assert.ok(text.includes('不可审核') || text.includes('不能审核') || text.includes('不可自审') || text.includes('不能批准自己的申请'));
const result = { status: 'PASS', campaignId, generationId: copy.generationId, resultRevision: 2,
  originalTaskSourceRead: true, actualDraftSaved: true, originalReviewSubmitted: true, campaignIdCarriedByHost: true,
  selfReviewWarningVisible: true, noApprovalOrPublication: true, noModelRequests: true, draftText: campaign.text };
writeFileSync(resolve(root, '.artifacts/itrade-test/B22-native-campaign.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
