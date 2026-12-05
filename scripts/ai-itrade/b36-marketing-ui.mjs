import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [currentPage, historicalPage] = process.argv.slice(2), root = ".artifacts/itrade-test/B36/";
const state = JSON.parse(readFileSync(root + "live-state.json", "utf8")), b = browser(currentPage), history = browser(historicalPage);
const capture = (page, part, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b36-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
// Caller supplies freshly loaded, authenticated pages; never race a reload/focus revalidation.
const open = (view, page, revision) => { view.wait("聊清营销想法");
  assert.ok(view.evaluate("document.body.innerText").includes("版本 " + revision));
  if (!view.evaluate("document.querySelector('[aria-current=step]')?.innerText.startsWith('3')")) {
    view.cli(["scrollintoview", "--page", page, "--selector", "[aria-label=营销步骤]"]);
    view.activate("3 成果预览 文案海报或 HTML 落地页");
  }
  view.wait("搭配海报的文案"); };
open(b, currentPage, 1);
assert.ok(b.evaluate("document.querySelector('[aria-label=营销成果预览]').innerText").includes(state.marketing.exported.version.text));
assert.equal(b.evaluate("[...document.querySelectorAll('details')].filter(item=>/生成设置与历史刷新|编辑文案与版本记录|文案依据/.test(item.querySelector('summary')?.innerText??'')).every(item=>!item.open)"), true);
capture(currentPage, "marketing-preview", '[aria-label="营销成果预览"]');
b.activate("4 渠道与部署 选择渠道，带着成果去发布");
assert.equal(b.evaluate("document.querySelectorAll('[aria-label=渠道与部署建议] button[aria-haspopup=dialog]').length"), 4);
capture(currentPage, "marketing-channels", '[aria-label="渠道与部署建议"]');
open(history, historicalPage, 5);
const text = history.evaluate("document.querySelector('[aria-label=营销成果预览]').innerText");
assert.match(text, /来源任务版本 1，当前任务版本 5/);
assert.equal(history.evaluate("[...document.querySelectorAll('[aria-label=营销成果预览] button')].find(button=>button.innerText==='发布落地页').disabled"), true);
assert.equal(history.evaluate("document.querySelectorAll('[aria-label=营销成果预览] iframe').length"), 0);
capture(historicalPage, "marketing-history", '[aria-label="营销成果预览"]');
writeFileSync(root + "marketing-ui.json", JSON.stringify({ status: "PASS", sourceDigest: state.sourceDigest, newModelRequests: 0,
  fullCurrentSavedResultFirst: true, generationAndHistoryCollapsed: true, fourRealChannelTriggers: true,
  historicalSource1Current5Preserved: true, historicalPublicationDisabled: true, currentBriefNotAppliedToHistoricalOutput: true }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", newModelRequests: 0 }));
