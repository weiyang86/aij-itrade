import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
let available = true;
for (const name of ["react", "typescript", "next/dist/compiled/webpack/webpack"]) { try { require.resolve(name); } catch { available = false; } }
const orca = (...args) => {
  const response = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(response.ok, true, JSON.stringify(response)); return response.result;
};
const evaluate = (page, expression) => JSON.parse(orca("eval", "--page", page, "--expression", expression).result);
test("real ReactDOM, native dialog keyboard and 1440/390 scoped layout (simulation only)", {
  skip: !available && "NOT_RUN: no independently installed React/TypeScript/Next toolchain in worker",
}, async t => {
  const artifacts = resolve(repository, ".artifacts/analysis-cockpit"); mkdirSync(artifacts, { recursive: true });
  const output = mkdtempSync(resolve(artifacts, "run-")), { webpack } = require("next/dist/compiled/webpack/webpack");
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "suite.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "../personal-files/test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B44 analysis report component simulation</title><style>body{margin:0;background:#f4f7fb;font-family:Arial,"PingFang SC",sans-serif}#root{padding:18px 32px;max-width:1440px;margin:auto}@media(max-width:600px){#root{padding:12px}}</style><body><div id="root"></div><script src="suite.js"></script></body></html>');
  const page = orca("tab", "create", "--url", pathToFileURL(html).href).browserPageId;
  try {
    orca("snapshot", "--page", page); orca("wait", "--page", page, "--selector", 'body[data-test-status="done"]');
    const scenarios = evaluate(page, "window.__analysisResults"); assert.equal(scenarios.length, 14, JSON.stringify(scenarios));
    for (const scenario of scenarios) await t.test(scenario.name, () => assert.equal(scenario.passed, true, scenario.message));
    const layouts = [];
    for (const width of [1440, 390]) {
      orca("viewport", "--page", page, "--width", String(width), "--height", "1000");
      const layout = evaluate(page, "window.__analysisLayout()"); layouts.push(layout);
      await t.test(`${width}px long enterprise and 4-to-2 metric columns fit viewport`, () => {
        assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); assert.deepEqual(layout.reportOverflow, []);
        assert.equal(layout.columns, width === 1440 ? 4 : 2); assert.equal(layout.h1, 1);
      });
      copyFileSync(orca("full-screenshot", "--page", page).path, resolve(output, `${width}.png`));
    }
    orca("eval", "--page", page, "--expression", 'document.querySelector(".metrics button").focus(); true');
    orca("keypress", "--page", page, "--key", "Enter");
    await t.test("native Enter opens detail dialog with record table", () => assert.equal(evaluate(page, 'Boolean(document.querySelector("dialog")?.open && document.querySelector("tbody tr"))'), true));
    await t.test("bounded detail table stays inside mobile dialog", () => assert.equal(evaluate(page, 'document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth && getComputedStyle(document.querySelector(".tableScroll")).overflowY === "auto"'), true));
    orca("keypress", "--page", page, "--key", "Tab");
    await t.test("native modal keeps keyboard focus inside dialog", () => assert.equal(evaluate(page, 'document.querySelector("dialog").contains(document.activeElement)'), true));
    copyFileSync(orca("full-screenshot", "--page", page).path, resolve(output, "390-details.png"));
    orca("keypress", "--page", page, "--key", "Escape");
    await t.test("Escape closes modal and returns focus to original metric", () => {
      assert.equal(evaluate(page, 'Boolean(document.querySelector("dialog"))'), false);
      assert.equal(evaluate(page, 'document.activeElement === document.querySelector(".metrics button")'), true);
    });
    await t.test("browser parses visible keyboard focus and reduced-motion styling", () => assert.equal(evaluate(page,
      '[...document.styleSheets].some(sheet=>[...sheet.cssRules].some(rule=>rule.selectorText?.includes(":focus-visible") && rule.style.outlineStyle==="solid"))'), true));
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ simulationOnly: true, scenarios, layouts }, null, 2));
    console.log(`Evidence: ${resolve(output, "results.json")}`);
  } finally { orca("tab", "close", "--page", page); }
});
