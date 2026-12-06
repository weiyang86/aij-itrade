import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B44/";
const build = JSON.parse(readFileSync(root + "build.json", "utf8"));
const report = JSON.parse(readFileSync(root + "saved-report.json", "utf8"));
const download = JSON.parse(readFileSync(root + "native-download.json", "utf8"));
assert.equal(download.filename, "analysis-decision-" + report.question.id + ".docx");
const capture = (part, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b44-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
b.wait("报告摘要");
assert.equal(b.evaluate("document.querySelector('[aria-label=\"已保存分析报告预览\"] h2').innerText"), report.question.title);
capture("report", '[aria-label="已保存分析报告预览"]');
capture("actions", '[aria-label="已保存分析报告预览"] section:nth-of-type(3)');
b.select("生成与当前统计周期", "7"); b.wait("周期已切换");
b.activate(/^最近 30 天报告/); b.wait("正在查看已保存的 30 天报告");
const mixed = b.evaluate("({days:document.querySelector('select[aria-label=\"生成与当前统计周期\"]').value,text:document.querySelector('[aria-label=\"已保存分析报告预览\"]').innerText})");
assert.equal(mixed.days, "7"); assert.ok(mixed.text.includes("保存周期：最近 30 天"));
capture("saved-period", '[aria-label="AI 分析决策"]');
b.select("生成与当前统计周期", "30"); b.wait("周期已切换"); b.activate(/^最近 30 天报告/); b.wait("报告摘要");
const network = b.cli(["network", "--page", page, "--limit", "500"]).entries.filter(e => /analysis-decisions/.test(e.url));
assert.equal(network.some(e => e.method === "POST" && /analysis-decisions$/.test(e.url)), false, "Period/history/read/download never generates again after reload");
writeFileSync(root + "ui.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, reportId: report.question.id,
  newReportSubmissions: 1, explicitGenerationSource: "native browser generation intent and original single saved decision Run",
  wordDownloadObserved: true, nativeDownload: download, savedPeriodStayedBound: true,
  newGenerationsDuringReadDownloadPeriodSwitch: 0, currentDays: 30, network }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", reportId: report.question.id, nativeWordDownload: true, savedPeriodStayedBound: true }));
