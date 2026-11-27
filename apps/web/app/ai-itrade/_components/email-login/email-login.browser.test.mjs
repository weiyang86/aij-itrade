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
const artifactRoot = resolve(repository, ".artifacts/itrade-test/email-login");
mkdirSync(artifactRoot, { recursive: true });
const output = mkdtempSync(resolve(artifactRoot, "run-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));

test("real ReactDOM email login: browser rendering and controlled DOM events", async t => {
  await new Promise((accept, reject) => webpack({
    mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "suite.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>IT-045/S2 synthetic component event tests</title><body><div id="root"></div><script src="suite.js"></script></body></html>');
  const created = orca("tab", "create", "--url", pathToFileURL(html).href);
  assert.equal(created.ok, true, JSON.stringify(created));
  const page = created.result.browserPageId;
  try {
    const waited = orca("wait", "--page", page, "--selector", 'body[data-test-status="done"]');
    assert.equal(waited.ok, true, JSON.stringify(waited));
    const result = orca("eval", "--page", page, "--expression", "window.__emailLoginResults");
    assert.equal(result.ok, true, JSON.stringify(result));
    const scenarios = JSON.parse(result.result.result);
    writeFileSync(resolve(output, "results.json"), JSON.stringify(result, null, 2));
    assert.ok(Array.isArray(scenarios), JSON.stringify(result));
    assert.equal(scenarios.length, 19);
    for (const scenario of scenarios) await t.test(scenario.name, () => assert.equal(scenario.passed, true, scenario.message));
  } finally {
    orca("tab", "close", "--page", page);
  }
});
