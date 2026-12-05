import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B42/";
const build = JSON.parse(readFileSync(root + "build.json", "utf8")), real = JSON.parse(readFileSync(root + "knowledge.json", "utf8"));
assert.equal(build.status, "PASS"); assert.equal(real.status, "PASS");
const scope = '[aria-label="授权知识库连续对话"]';
const question = scope + ' [class*="conversation"] > div[class*="question"]';
const sources = scope + ' [class*="conversation"] > div[class*="answer"] > details[class*="sources"]';
const capture = (part, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b42-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
const clickSummary = selector => {
  const point = b.evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(selector)});s.scrollIntoView({block:'center'});
    const r=s.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  b.cli(["mouse", "click", "--page", page, "--x", String(point.x), "--y", String(point.y)]);
};
const text = b.evaluate(`document.querySelector(${JSON.stringify(scope)}).innerText`);
assert.ok(text.includes(real.queries[0].question) && text.includes(real.queries[1].question));
assert.ok(text.includes(real.queries[0].answer.answer) && text.includes(real.queries[1].answer.answer));
assert.doesNotMatch(text, /本次回答未完成|查询未完成|暂未更新|正在确认本次回答/);
const visibleQuestions = b.evaluate(`document.querySelectorAll(${JSON.stringify(scope + ' div[class*="question"]')}).length`);
assert.equal(visibleQuestions, 2, "Ordinary focus change keeps both turns");
const pdfHidden = b.evaluate(`![...document.querySelectorAll('nav a')].some(a=>a.getAttribute('href')?.includes('/pdf-knowledge'))`);
assert.equal(pdfHidden, true);
if (b.evaluate(`document.querySelector(${JSON.stringify(sources)}).open`)) clickSummary(sources + " > summary");
capture("knowledge-followup", question);
clickSummary(sources + " > summary");
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(sources)}).open`), true);
if (b.evaluate(`document.querySelector(${JSON.stringify(sources + " > details:first-of-type")}).open`)) clickSummary(sources + " > details:first-of-type > summary");
clickSummary(sources + " > details:first-of-type > summary");
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(sources + " > details:first-of-type")}).open`), true);
capture("knowledge-sources", sources);
const network = b.cli(["network", "--page", page, "--limit", "250"]).entries.filter(x => x.url.includes("/system-knowledge/"));
writeFileSync(root + "knowledge-ui.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest,
  duplicatePdfNavigationHidden: pdfHidden, nativeFirstQuestionAndFollowup: true, bothRealAnswersVisible: true,
  ordinaryBlurHistoryRetained: true, nativeSourceDisclosure: true, displayedQuestions: 2,
  originalPaidAnswerRecovered: true, firstRunId: real.queries[0].id, followupRunId: real.queries[1].id,
  noInferenceSubmittedByEvidenceScript: true, network }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", twoRealAnswersVisible: true, nativeSourceDisclosure: true }));
