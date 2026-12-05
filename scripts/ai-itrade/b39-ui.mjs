import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page, resume] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B39/";
assert.ok(!resume || resume === "--finish-unsaved");
const build = JSON.parse(readFileSync(root + "build.json", "utf8")); assert.equal(build.status, "PASS");
const guide = '[aria-label="当前任务进度与下一步"]';
const capture = (part, selector = guide) => execFileSync(process.execPath, ["scripts/ai-itrade/b39-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
const waitStep = step => b.cli(["wait", "--page", page, "--selector", `[aria-label="营销步骤"] li:nth-child(${step}) button[aria-current="step"]`, "--timeout", "15000"]);
const go = label => { b.activate(label, '[aria-label="营销步骤"]'); waitStep(2); };
const tab = label => {
  const c = b.control("tab", label, '[aria-label="营销方案分步"]');
  b.cli(["focus", "--page", page, "--element", c.ref, "--expect-url", c.url]);
  b.cli(["keypress", "--page", page, "--key", "Enter", "--expect-url", c.url]);
  const id = { "2.1 回答需求": "answers", "2.4 确认方案": "review" }[label];
  b.cli(["wait", "--page", page, "--selector", `[role=tab][aria-selected=true][id$="-tab-${id}"]`, "--timeout", "15000"]);
};
const button = label => b.activate(label, guide);
b.wait("AI 数字营销"); b.cli(["snapshot", "--page", page, "--interactive", "--selector", guide]);
go(/^2 对话定方案/); tab("2.1 回答需求");
b.wait("继续当前进度：2.4 确认方案");
button("继续当前进度：2.4 确认方案 →"); b.wait("方案已准备好，可以进入成果预览");
assert.equal(b.evaluate("document.querySelector('[role=tab][aria-selected=true]').innerText"), "2.4 确认方案");
if (!resume) {
  capture("journey-overview", '[aria-label="AI 数字营销"]');
  capture("journey-review");
  capture("journey-scrolled", '[data-marketing-location="save-plan"]');
} else assert.equal(JSON.parse(readFileSync(root + "screens.json", "utf8")).sourceDigest, build.sourceDigest);
const visibility = b.evaluate(`(()=>{const g=document.querySelector(${JSON.stringify(guide)}),r=g.getBoundingClientRect(),h=document.querySelector('header')?.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight,sticky:getComputedStyle(g).position,headerBottom:h?.bottom,buttonColor:getComputedStyle(g.querySelector('button')).color}})()`);
assert.equal(visibility.sticky, "sticky"); assert.ok(visibility.top >= 48 && visibility.bottom < visibility.height);
assert.equal(visibility.buttonColor, "rgb(255, 255, 255)");
const current = b.control("button", "确认方案，进入成果预览 →", guide);
b.cli(["focus", "--page", page, "--element", current.ref, "--expect-url", current.url]);
const keyboard = b.evaluate("({focusVisible:document.activeElement.matches(':focus-visible'),outline:getComputedStyle(document.activeElement).outlineWidth,windowFocused:document.hasFocus(),label:document.activeElement.innerText})");
assert.ok(parseFloat(keyboard.outline) >= 2); assert.match(keyboard.label, /确认方案，进入成果预览/);
b.cli(["keypress", "--page", page, "--key", "Enter", "--expect-url", current.url]);
waitStep(3); b.wait("成果已保存，可下载或查看发布建议");
if (!resume) capture("journey-result");
button("下一步：渠道与部署 →"); waitStep(4);
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(guide)}).innerText.includes('已发布')`), false);
button("返回成果预览与下载"); waitStep(3);
go(/^2 对话定方案/); tab("2.4 确认方案"); b.wait("方案已准备好，可以进入成果预览");
b.activate("确认方案，进入成果预览 →", '[data-marketing-location="review"]'); waitStep(3);
go(/^2 对话定方案/); tab("2.4 确认方案");
// Presentation setup only: the existing disclosure is outside this card's behavior.
// Native form input below still exercises the real owner and its unsaved guards.
b.evaluate("(()=>{document.querySelector('[data-marketing-location=\"review\"] details[class*=\"editorDisclosure\"]').open=true;return true})()");
assert.equal(b.evaluate("document.querySelector('[data-marketing-location=\"review\"] details[class*=\"editorDisclosure\"]').open"), true);
b.fill("内容主题建议 1", "B39合成验收的未保存主题，不提交数据库"); b.wait("先保存方案修改，再继续");
assert.equal(b.evaluate("[...document.querySelectorAll('[data-marketing-location=\"review\"] button')].some(x=>x.innerText.includes('进入成果预览')&&!x.disabled)"), false);
button("去保存方案修改");
b.cli(["wait", "--page", page, "--selector", '[data-marketing-location="save-plan"] > button:focus', "--timeout", "15000"]);
assert.equal(b.evaluate("document.activeElement.innerText"), "保存审阅为新方案版本");
capture("journey-unsaved", '[data-marketing-location="save-plan"]');
const network = b.cli(["network", "--page", page, "--limit", "500"]).entries.filter(item => item.url.includes("/api/"));
assert.equal(network.some(item => !["GET", "OPTIONS"].includes(item.method)), false, "Navigation must not save/generate/publish");
writeFileSync(root + "ui.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest,
  nextStepNavigation: true, localContinuation: true, resumeSavedPlan: true, unsavedGuard: true,
  visibility, keyboard, network, newModelRequests: 0, navigationSavedOrGenerated: false,
  disclosureSetup: "DOM view-only expansion; original native form input and navigation controls tested" }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", nextStepNavigation: true, unsavedGuard: true, newModelRequests: 0 }));
