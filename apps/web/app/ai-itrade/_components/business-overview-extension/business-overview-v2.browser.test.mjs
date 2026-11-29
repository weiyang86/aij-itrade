import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../../../..");
const artifacts = resolve(repository, ".artifacts/business-overview-v2/dist"); mkdirSync(artifacts, { recursive: true });
const output = mkdtempSync(resolve(artifacts, "run-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result;
};
const evaluate = (browser, expression) => JSON.parse(orca("eval", "--page", browser, "--expression", expression).result.result);

test("synthetic ReactDOM interaction, privacy transitions, responsive layout and native keyboard", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "suite.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"], alias: { "@aij/ui": resolve(repository, "packages/ui/src/index.ts") } },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "../personal-files/test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B12-B v2 synthetic component verification</title><style>body{margin:0;background:#f5f7fa;font-family:Arial,"PingFang SC",sans-serif}#root{padding:16px;max-width:1440px;margin:auto}</style><body><div id="root"></div><script src="suite.js"></script></body></html>');
  const browser = orca("tab", "create", "--url", pathToFileURL(html).href).result.browserPageId;
  try {
    orca("snapshot", "--page", browser);
    orca("wait", "--page", browser, "--selector", 'body[data-test-status="done"]');
    const scenarios = evaluate(browser, "window.__overviewResults"); assert.equal(scenarios.length, 11, JSON.stringify(scenarios));
    for (const scenario of scenarios) await t.test(scenario.name, () => assert.equal(scenario.passed, true, scenario.message));
    const layouts = [], screenshots = [];
    for (const width of [1440, 390]) {
      orca("viewport", "--page", browser, "--width", String(width), "--height", "960");
      const layout = evaluate(browser, "window.__overviewLayout()"); layouts.push(layout);
      await t.test(`${width}px long enterprise and record stay inside viewport`, () => { assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); assert.equal(layout.metrics, 8); });
      const screenshot = orca("full-screenshot", "--page", browser).result;
      const artifactPath = resolve(output, `${width}.png`); copyFileSync(screenshot.path, artifactPath);
      screenshots.push({ ...screenshot, artifactPath });
    }
    const before = evaluate(browser, "window.__overviewKeyboardCount()");
    orca("eval", "--page", browser, "--expression", '[...document.querySelectorAll("button")].find(b=>b.textContent==="刷新概览").focus(); true');
    orca("keypress", "--page", browser, "--key", "Tab");
    orca("keypress", "--page", browser, "--key", "Shift+Tab");
    orca("keypress", "--page", browser, "--key", "Enter");
    const focus = evaluate(browser, "window.__overviewKeyFocus");
    const focusRule = evaluate(browser, '({present:[...document.styleSheets].some(s=>[...s.cssRules].some(r=>r.selectorText?.includes(".workbench :focus-visible")&&r.style.outlineStyle==="solid"))})');
    const keyboard = { passed: evaluate(browser, "window.__overviewKeyboardCount()") === before + 1 && focus.label === "刷新概览" && focusRule.present,
      focus, focusRule, focusVisual: focus.documentFocused ? "OBSERVED" : "NOT_RUN_BACKGROUND_DOCUMENT" };
    await t.test("Tab returns to refresh, Enter activates once and browser parses focus-visible rule", () => {
      assert.equal(evaluate(browser, "window.__overviewKeyboardCount()"), before + 1);
      assert.equal(focus.label, "刷新概览"); assert.equal(focusRule.present, true);
    });
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ syntheticOnly: true, scenarios, layouts, screenshots, keyboard }, null, 2));
    console.log(`Evidence: ${resolve(output, "results.json")}`);
  } finally { orca("tab", "close", "--page", browser); }
});
