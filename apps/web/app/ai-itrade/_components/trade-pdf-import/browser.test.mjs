import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../../../.."), artifacts = resolve(repository, ".artifacts/trade-pdf-import");
mkdirSync(artifacts, { recursive: true }); const output = mkdtempSync(resolve(artifacts, "preview-"));
const producer = resolve(process.env.API_PRODUCER_ROOT ?? repository, "apps/api/src/plugins/ai-itrade/trade-pdf-import/contract-samples.json");
const samples = JSON.parse(readFileSync(producer, "utf8"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result;
};
const evaluate = (page, expression) => JSON.parse(orca("eval", "--page", page, "--expression", expression).result.result);

test("component-only actual React lifecycle, privacy, exact pages and responsive original styles", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "fixture.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }), __TRADE_PDF_SAMPLES__: JSON.stringify(samples) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "../personal-files/test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B17-B component-only candidate preview</title><style>body{margin:0;background:#f5f7fa;font-family:Arial,"PingFang SC",sans-serif}#root{padding:16px;max-width:1440px;margin:auto}body>p{margin:16px;color:#775822}</style><body><p>组件候选预览 · 合成 PDF 样本 / 交互 doubles · 无真实会话、数据库、模型调用</p><div id="root"></div><script src="fixture.js"></script></body></html>');
  const page = orca("tab", "create", "--url", pathToFileURL(html).href).result.browserPageId;
  try {
    orca("snapshot", "--page", page);
    orca("wait", "--page", page, "--selector", 'body[data-test-status="done"]');
    const scenarios = evaluate(page, "window.__tradePdfResults"); assert.equal(scenarios.length, 9, JSON.stringify(scenarios));
    for (const scenario of scenarios) await t.test(scenario.name, () => assert.equal(scenario.passed, true, scenario.message));
    const layouts = [], screenshots = [];
    for (const width of [1440, 390]) {
      orca("viewport", "--page", page, "--width", String(width), "--height", "960");
      const layout = evaluate(page, "window.__tradePdfLayout()"); layouts.push(layout);
      await t.test(`${width}px original trade styles fit long enterprise/file/checksum/source`, () => {
        assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); assert.equal(layout.source, true); assert.equal(layout.focusRule, true);
      });
      const screenshot = orca("full-screenshot", "--page", page).result, artifactPath = resolve(output, `${width}.png`);
      copyFileSync(screenshot.path, artifactPath); screenshots.push(artifactPath);
    }
    orca("click", "--page", page, "--selector", "#trade-pdf-history-tab");
    const before = evaluate(page, "window.__tradePdfCalls()");
    orca("eval", "--page", page, "--expression", '[...document.querySelectorAll("button")].find(b=>b.textContent==="刷新导入记录").focus(); true');
    orca("keypress", "--page", page, "--key", "Tab"); orca("keypress", "--page", page, "--key", "Shift+Tab");
    const focused = evaluate(page, "({text:document.activeElement.textContent})").text; orca("keypress", "--page", page, "--key", "Enter");
    await t.test("native Tab/Shift+Tab returns to refresh and Enter issues one controlled read", () => { assert.equal(focused, "刷新导入记录"); assert.equal(evaluate(page, "window.__tradePdfCalls()"), before + 1); });
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ componentOnly: true, producer, provenance: samples.provenance, scenarios, layouts, screenshots, keyboard: { passed: true, focused } }, null, 2));
    console.log(`Component-only evidence: ${resolve(output, "results.json")}`);
  } finally { orca("tab", "close", "--page", page); }
});
