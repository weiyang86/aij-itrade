import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../../../..");
// Existing repository lint ignores dist bundles; keep generated third-party code out of source lint.
const artifactRoot = resolve(here, ".test-artifacts/dist");
mkdirSync(artifactRoot, { recursive: true });
const output = mkdtempSync(resolve(artifactRoot, "run-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result;
};
const evaluate = (browser, expression) => JSON.parse(orca("eval", "--page", browser, "--expression", expression).result.result);

test("synthetic ReactDOM component events, account isolation, 390/1440 layout and keyboard", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "suite.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IT-010-F synthetic component tests</title><style>body{margin:0;background:#f5f8fc}#root{padding:16px;max-width:1440px;margin:auto}</style><body><div id="root"></div><script src="suite.js"></script></body></html>');
  const browser = orca("tab", "create", "--url", pathToFileURL(html).href).result.browserPageId;
  try {
    orca("wait", "--page", browser, "--selector", 'body[data-test-status="done"]');
    const scenarios = evaluate(browser, "window.__personalFilesResults");
    assert.equal(scenarios.length, 10, JSON.stringify(scenarios));
    for (const scenario of scenarios) await t.test(scenario.name, () => assert.equal(scenario.passed, true, scenario.message));
    const layouts = [];
    for (const width of [390, 1440]) {
      orca("viewport", "--page", browser, "--width", String(width), "--height", "960");
      const layout = evaluate(browser, "window.__personalFilesLayout()"); layouts.push(layout);
      await t.test(`${width}px no overflow, labeled keyboard-focusable file input, no static download URL`, () => {
        assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width, JSON.stringify(layout));
        assert.deepEqual(layout.overflow, []); assert.equal(layout.focusable, true); assert.equal(layout.noStaticDownload, true);
      });
    }
    const before = evaluate(browser, "window.__personalFilesKeyboardCount()");
    orca("eval", "--page", browser, "--expression", '[...document.querySelectorAll("button")].find(button=>button.textContent==="刷新列表").focus(); true');
    orca("keypress", "--page", browser, "--key", "Enter");
    await t.test("native Enter activates focused refresh button", () => assert.ok(evaluate(browser, "window.__personalFilesKeyboardCount()") > before));
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ syntheticOnly: true, scenarios, layouts, keyboard: "passed" }, null, 2));
  } finally { orca("tab", "close", "--page", browser); }
});
