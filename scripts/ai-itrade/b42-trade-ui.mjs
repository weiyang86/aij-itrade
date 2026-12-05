import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B42/";
const build = JSON.parse(readFileSync(root + "build.json", "utf8")); assert.equal(build.status, "PASS");
const analysis = '[aria-label="贸易分析建议与人工确认"]', reports = '[aria-label="企业文档人工复核报告"]';
const stage = step => {
  b.activate(new RegExp("^" + step + " "), '[aria-label="贸易文档处理步骤"]');
  b.cli(["wait", "--page", page, "--selector", `[aria-label="贸易文档处理步骤"] li:nth-child(${step}) button[aria-current=step]`, "--timeout", "15000"]);
};
const capture = (part, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b42-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
b.cli(["snapshot", "--page", page, "--interactive"]); stage(3); b.wait("经营分析结果 · 待人工核实");
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(analysis)}).innerText.includes('商业价值')`), true);
capture("trade-business", analysis);
stage(4); b.wait("合规与物流风险提示");
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(analysis)}).innerText.includes('工期紧凑')`), true);
capture("trade-risk", analysis);
stage(5); b.wait("保存的报告与 Word 成果"); b.wait("已保存报告预览");
const oldError = "选定来源还没有可保存的分析结果";
assert.equal(b.evaluate(`document.querySelector(${JSON.stringify(reports)}).innerText.includes(${JSON.stringify(oldError)})`), false);
const saved = b.activate("保存分析草稿与报告", reports); b.wait("报告已保存，可预览或下载 Word");
const downloaded = b.activate("下载 Word 报告", reports); b.wait("Word 报告已下载。");
capture("trade-report", reports);
const network = b.cli(["network", "--page", page, "--limit", "250"]).entries.filter(x => x.url.includes("/api/"));
assert.equal(network.some(x => /\/analyses(?:\?|$)|\/recognitions(?:\?|$)/.test(x.url) && x.method === "POST"), false);
assert.ok(network.some(x => /\/reports$/.test(x.url) && x.method === "POST" && x.status === 201));
assert.ok(network.some(x => /\/word\?/.test(x.url) && x.method === "GET" && x.status === 200));
writeFileSync(root + "trade-ui.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest,
  newModelSubmissions: 0, nativeStagesAndReportSave: true, nativeWordDownload: true, reportSnapshotReused: true,
  savedEffects: saved.effects, downloadEffects: downloaded.effects, network }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", nativeReportSaveAndWord: true, newModelSubmissions: 0 }));
