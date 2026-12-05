import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../../../.."), output = mkdtempSync(resolve(tmpdir(), "itrade-b22-workflow-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result;
};
const evaluate = (page, expression) => JSON.parse(orca("eval", "--page", page, "--expression", expression).result.result);

test("B22 actual original-panel React lifecycle with component doubles, no real models or host claims", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "workflow.browser-fixture.mjs"), output: { path: output, filename: "fixture.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "workflow.test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B22 workflow component check</title><style>body{margin:0;background:#f5f7fa;font-family:Arial,"PingFang SC",sans-serif}#root{padding:16px;max-width:1440px;margin:auto}body>p{margin:16px;color:#775822}</style><body><p>组件候选检查 · 合成状态与交互 doubles · 无真实会话、数据库或模型调用</p><div id="root"></div><script src="fixture.js"></script></body></html>');
  const page = orca("tab", "create", "--url", pathToFileURL(html).href).result.browserPageId;
  try {
    orca("snapshot", "--page", page);
    orca("wait", "--page", page, "--selector", 'body[data-test-status="done"]');
    const scenarios = evaluate(page, "window.__workflowResults"); assert.equal(scenarios.length, 11, JSON.stringify(scenarios));
    for (const scenario of scenarios) await t.test(scenario.name, () => assert.equal(scenario.passed, true, scenario.message));
    const layouts = [], screenshots = [];
    for (const width of [1440, 390]) {
      orca("viewport", "--page", page, "--width", String(width), "--height", "960");
      const layout = evaluate(page, "window.__workflowLayout()"); layouts.push(layout);
      await t.test(`${width}px scoped original styles fit; narrow step bar scrolls within its region`, () => {
        assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); if (width === 390) assert.equal(layout.stepScroller, "auto");
      });
      const screenshot = orca("full-screenshot", "--page", page).result, artifactPath = resolve(output, `${width}.png`);
      copyFileSync(screenshot.path, artifactPath); screenshots.push(artifactPath);
    }
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ componentOnly: true, scenarios, layouts, screenshots, calls: evaluate(page, "window.__workflowCalls") }, null, 2));
    console.log(`Component-only evidence: ${resolve(output, "results.json")}`);
  } finally { orca("tab", "close", "--page", page); }
});
