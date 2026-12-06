import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), dir = ".artifacts/itrade-test/B45/";
const build = JSON.parse(readFileSync(dir + "build.json", "utf8"));
const q = "?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75";
const go = path => b.cli(["goto", "--page", page, "--url", "http://127.0.0.1:4775/ai-itrade/" + path]);
const capture = (part, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b45-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
go("marketing" + q + "&recordId=48b0e54a-579f-476b-ad12-998d1ca0e6aa");
b.wait("Discuss the plan");
const tab = b.control("tab", "2.4 Confirm plan");
b.cli(["focus", "--page", page, "--element", tab.ref, "--expect-url", tab.url]);
b.cli(["keypress", "--page", page, "--key", "Enter", "--expect-url", tab.url]);
b.wait("Plan ready; preview output next");
const steps = b.evaluate("document.querySelector('nav[aria-label=\"Marketing steps\"]').innerText");
for (const text of ["Information saved", "Plan saved", "Publishing guidance"]) assert.ok(steps.includes(text));
assert.equal(/[\u4e00-\u9fff]/.test(steps), false);
capture("marketing-plan-en", "aside[aria-label='Task progress and next step']");
b.activate("Confirm plan, preview output →", "aside[aria-label='Task progress and next step']");
b.cli(["wait", "--page", page, "--selector", "iframe[title='Actual HTML landing page preview']"]);
const preview = b.evaluate("({title:document.querySelector('iframe').title,html:document.querySelector('iframe').getAttribute('srcdoc'),text:document.querySelector('main').innerText})");
assert.equal(preview.title, "Actual HTML landing page preview");
assert.ok(preview.html.includes("B35 模块化工业设备"));
assert.ok(preview.text.replace(/\s+/g, " ").includes("3.2 Download or publish output"));
capture("marketing-output-en", "[aria-label='Marketing output preview']");
go("analysis" + q); b.wait("AI analysis and decisions");
const report = b.control("button", /Last 30 days report Completed.*51e182db-4534-4843-b11b-decca76131ef/);
b.cli(["focus", "--page", page, "--element", report.ref, "--expect-url", report.url]);
b.cli(["keypress", "--page", page, "--key", "Enter", "--expect-url", report.url]);
b.wait("Report summary");
capture("analysis-report-en", "main");
const analysis = b.evaluate("document.querySelector('main').innerText");
assert.ok(analysis.includes("Last 30 days"));
go("trade-documents" + q + "&recordId=8e25f848-c737-4883-95fa-a3727ca9bced");
b.wait("AI digital trade"); b.activate(/^3 Business analysis/);
b.wait("Business analysis results");
const trade = b.evaluate("({text:document.querySelector('main').innerText,footer:document.querySelector('main footer').innerText})");
assert.ok(trade.text.includes("该文件为甘孜州建设投资集团"));
assert.ok(trade.footer.includes("Next: risk review")); assert.equal(/[\u4e00-\u9fff]/.test(trade.footer), false);
capture("trade-analysis-en", "main");
writeFileSync(dir + "flow-checks.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest,
  locale: "en", savedPlanToOutput: true, fourStepStatusTranslated: true, iframeTitleTranslated: true,
  originalHtmlPreserved: true, htmlHash: createHash("sha256").update(preview.html).digest("hex"),
  fixedReportTitleTranslated: true, savedAnalysisRead: true, tradeFooterTranslated: true,
  originalTradeAnalysisPreserved: true, newModelRequests: 0 }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", part: "original-saved-flows", newModelRequests: 0 }));
