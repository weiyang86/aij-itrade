import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B38/";
const http = JSON.parse(readFileSync(root + "http.json", "utf8"));
const capture = (part, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b38-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
const go = label => { b.cli(["scrollintoview", "--page", page, "--selector", "[aria-label=营销步骤]"]); b.activate(label); };
function tab(label) {
  const c = b.control("tab", label, '[aria-label="营销方案分步"]');
  b.cli(["focus", "--page", page, "--element", c.ref, "--expect-url", c.url]);
  b.cli(["keypress", "--page", page, "--key", "Enter", "--expect-url", c.url]);
}
b.wait("AI 数字营销");
go("2 对话定方案 说清对象、卖点与成果形式"); b.wait("2.1 回答需求");
const labels = ["2.1 回答需求", "2.2 确认简报", "2.3 生成方案", "2.4 确认方案"], tabs = [];
for (const [index, label] of labels.entries()) {
  tab(label);
  const state = b.evaluate("[...document.querySelectorAll('[aria-label=\"AI 数字营销\"] [role=tabpanel]')].filter(x=>x.getClientRects().length).map(x=>({label:x.getAttribute('aria-labelledby'),hidden:x.hidden}))");
  assert.equal(state.length, 1, label); tabs.push({ label, state });
  capture("marketing-tab-" + (index + 1), '[aria-label="AI 数字营销"]');
}
tab(labels[0]);
b.fill("这次最想打动谁？", "B38合成经销商，验证Tab保留输入");
tab(labels[1]); tab(labels[2]); tab(labels[3]); tab(labels[0]);
assert.equal(b.evaluate("document.querySelector('[aria-label=\"回答营销需求\"] textarea').value"), "B38合成经销商，验证Tab保留输入");
b.activate("记录回答，继续下一问");
const answer = b.cli(["snapshot", "--page", page, "--interactive", "--selector", '[aria-label="回答营销需求"]']);
const text = Object.values(answer.refs).find(value => value.role === "textbox"); assert.ok(text);
b.fill(text.name, "B38合成产品便于演练，不含商业承诺"); b.activate("记录回答，继续下一问");
const checkbox = b.control("checkbox", "微信朋友圈");
b.cli(["check", "--page", page, "--element", checkbox.ref, "--expect-url", checkbox.url]);
b.activate("记录回答，继续下一问"); b.activate(/^文案 \+ 营销海报/); b.activate("记录回答，查看简报");
b.wait("简报有待保存的输入");
assert.equal(b.evaluate("document.querySelector('[role=tab][aria-selected=true]').innerText"), labels[1]);
tab(labels[3]);
const focused = b.control("tab", labels[3]); b.cli(["focus", "--page", page, "--element", focused.ref]);
b.cli(["keypress", "--page", page, "--key", "Home"]);
const keyboard = b.evaluate("({label:document.activeElement.innerText,selected:document.activeElement.getAttribute('aria-selected'),focusVisible:document.activeElement.matches(':focus-visible'),outline:getComputedStyle(document.activeElement).outlineWidth,windowFocused:document.hasFocus()})");
assert.equal(keyboard.label, labels[0]); assert.equal(keyboard.selected, "true"); assert.ok(keyboard.focusVisible && parseFloat(keyboard.outline) >= 2);
go("3 成果预览 文案海报或 HTML 落地页"); b.wait("3.1");
assert.equal(b.evaluate("[...document.querySelectorAll('p')].some(x=>x.getClientRects().length&&x.innerText.includes('暂时无法生成，请确认'))"), false);
capture("marketing-result", '[aria-label="营销成果预览"]');
const network = b.cli(["network", "--page", page, "--limit", "200"]).entries.filter(item => item.url.includes("/api/"));
assert.equal(network.some(item => !["GET", "OPTIONS"].includes(item.method)), false);
writeFileSync(root + "ui-marketing.json", JSON.stringify({ status: "PASS", sourceDigest: http.sourceDigest, database: http.database,
  customerFilesUsedForAcceptance: false, newModelRequests: 0, tabs, keyboard, network, localInputRetained: true,
  navigationSavedOrGenerated: false, genericBannerRemoved: true }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", tabs: tabs.length, newModelRequests: 0, keyboard }));
