import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
require("ts-node").register({ project: resolve(repository, "apps/api/tsconfig.json"), transpileOnly: true });
const { syntheticWordSnapshot } = require(resolve(repository, "apps/api/src/plugins/ai-itrade/trade-reports/word-sample.ts"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const output = mkdtempSync(resolve(tmpdir(), "itrade-b35-components-"));
function orca(...args) {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result.result;
}
test("B42 original panels reuse one analysis, save and download through primary keyboard actions at 1440 and 390", async () => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "b35.browser-fixture.mjs"), output: { path: output, filename: "fixture.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "workflow.test-loader.cjs") }] }
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B35 component-only synthetic workflow</title><style>body{margin:0;background:#f5f7fa;font-family:Arial,"PingFang SC",sans-serif}#root{padding:16px;max-width:1440px;margin:auto;box-sizing:border-box}.fixture-note{margin:16px;color:#775822}</style><body><p class="fixture-note">组件验证，合成资料，无真实会话、数据库或模型调用</p><div id="root"></div><script>window.__b35Snapshot=' + JSON.stringify(syntheticWordSnapshot()).replaceAll("<", "\\u003c") + '</script><script src="fixture.js"></script></body></html>');
  const page = orca("tab", "create", "--url", pathToFileURL(html).href).browserPageId;
  const evidence = [];
  try {
    orca("snapshot", "--page", page);
    orca("wait", "--page", page, "--text", "提取的关键字段");
    for (const width of [1440, 390]) {
      orca("viewport", "--page", page, "--width", String(width), "--height", "960");
      for (const step of [2, 3, 4, 5]) {
        orca("focus", "--page", page, "--selector", `nav[aria-label="贸易文档处理步骤"] li:nth-child(${step}) button`);
        orca("keypress", "--page", page, "--key", "Enter");
        if (step === 3 || step === 4) orca("wait", "--page", page, "--selector", 'section[aria-label="不可变模型分析建议"]');
        else orca("wait", "--page", page, "--text", step === 2 ? "提取的关键字段" : width === 1440 ? "报告内容预览 · 待核实" : "下载 Word 报告");
        assert.equal(orca("eval", "--page", page, "--expression", `document.querySelector('nav li:nth-child(${step}) button').getAttribute('aria-current')`).result, "step");
        if (step === 5 && width === 1440) {
          const reportScope = 'section[aria-label="企业文档人工复核报告"]';
          orca("focus", "--page", page, "--selector", `${reportScope} button[aria-label="保存分析草稿与报告"]`);
          orca("keypress", "--page", page, "--key", "Enter");
          orca("wait", "--page", page, "--text", "下载 Word 报告");
          orca("focus", "--page", page, "--selector", `${reportScope} button:nth-child(2)`);
          orca("keypress", "--page", page, "--key", "Enter");
          orca("wait", "--page", page, "--text", "Word 报告已下载。");
          const visibleText = orca("eval", "--page", page, "--expression", "document.getElementById('root').innerText").result;
          assert.doesNotMatch(visibleText, /Run|Trace|Prompt|幂等|绑定|JSON|已到报告步骤/);
        }
        const layout = JSON.parse(orca("eval", "--page", page, "--expression", "JSON.stringify(window.__b35Layout())").result);
        assert.ok(layout.scrollWidth <= width, JSON.stringify(layout)); assert.deepEqual(layout.overflow, []);
        if (width === 390) assert.equal(layout.stepScroller, "auto");
        const shot = orca("full-screenshot", "--page", page), path = resolve(output, `${width}-step${step}.png`);
        copyFileSync(shot.path, path); evidence.push({ width, step, layout, screenshot: path });
      }
    }
    const calls = JSON.parse(orca("eval", "--page", page, "--expression", "JSON.stringify(window.__b35Calls)").result);
    assert.deepEqual(calls.map(call => call[0]), ["reports.create", "reports.word", "download.sink"]);
    assert.equal(calls[0][1].analysisId, "synthetic-analysis"); assert.equal(calls[0][1].analysisRevision, 1); assert.equal(calls[0][1].sourceRevision, 2);
    writeFileSync(resolve(output, "evidence.json"), JSON.stringify({ componentOnly: true, syntheticDownloadBytesOnly: true, evidence, calls }, null, 2));
    console.log(`Component-only B42 evidence: ${resolve(output, "evidence.json")}`);
  } catch (error) {
    writeFileSync(resolve(output, "failure.json"), JSON.stringify({ snapshot: orca("snapshot", "--page", page), console: orca("console", "--page", page, "--limit", "10") }, null, 2));
    console.log(`B42 browser failure diagnostics: ${resolve(output, "failure.json")}`); throw error;
  } finally { orca("tab", "close", "--page", page); }
});
