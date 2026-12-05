import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B41/";
const read = name => JSON.parse(readFileSync(root + name + ".json", "utf8")), build = read("build"), real = read("run");
assert.equal(build.status, "PASS"); assert.equal(real.status, "PASS");
const selector = '[aria-label="贸易分析建议与人工确认"]';
const capture = part => execFileSync(process.execPath, ["scripts/ai-itrade/b41-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
const stage = step => {
  b.activate(new RegExp("^" + step + " "), '[aria-label="贸易文档处理步骤"]');
  b.cli(["wait", "--page", page, "--selector", `[aria-label="贸易文档处理步骤"] li:nth-child(${step}) button[aria-current=step]`, "--timeout", "15000"]);
};
const history = () => b.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)});const d=[...r.querySelectorAll('details')].find(x=>x.querySelector('summary')?.innerText.includes('分析历史与保存版本'));if(d)d.open=true;return !!d})()`);
b.wait("AI 数字贸易"); b.cli(["snapshot", "--page", page, "--interactive"]);
stage(3); b.wait("处理完成");
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(selector)}).innerText.includes('商业价值')`), true);
capture("analysis-success");
assert.equal(history(), true);
b.activate("查看分析 3bffa721-7968-4aff-9e51-dc83007958b5，源版本 1", selector);
b.wait("本次分析已停止");
const stopped = b.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)});return {progress:!!r.querySelector('progress,[role=progressbar]'),text:r.innerText,retry:[...r.querySelectorAll('button')].some(x=>x.innerText==='重新分析此文档（可能产生费用）'&&!x.disabled)}})()`);
assert.equal(stopped.progress, false); assert.equal(stopped.retry, true); assert.doesNotMatch(stopped.text, /66%|请稍候/);
capture("analysis-stopped");
history(); b.activate(`查看分析 ${real.analysisId}，源版本 1`, selector); b.wait("处理完成");
stage(4); b.wait("合规与物流风险提示");
assert.equal(b.evaluate(`!!document.querySelector(${JSON.stringify(selector)}).querySelector('[aria-label="不可变模型分析建议"]')`), true);
stage(3);
const network = b.cli(["network", "--page", page, "--limit", "250"]).entries.filter(item => item.url.includes("/api/"));
assert.equal(network.some(item => !["GET", "OPTIONS"].includes(item.method)), false);
writeFileSync(root + "ui.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, successVisible: true, oldFailureStopped: true,
  riskViewAccessible: true, newModelSubmissions: 0, network,
  historyDisclosureSetup: "DOM view-only expansion; original native history/stage buttons used" }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", successVisible: true, oldFailureStopped: true, newModelSubmissions: 0 }));
