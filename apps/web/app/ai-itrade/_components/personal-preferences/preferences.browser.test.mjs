import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
const output = mkdtempSync(resolve(tmpdir(), "itrade-b15-d-browser-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result.result;
};
const evaluate = (page, expression) => {
  const value = orca("eval", "--page", page, "--expression", expression).result;
  try { return JSON.parse(value); } catch { return value; }
};
const click = (page, label) => evaluate(page, `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)});if(!b||b.disabled)throw Error('No enabled button');b.click();return true})()`);

test("synthetic actual React form: native keyboard, CAS conflict, identity clear, states and five-language 1440/390 layout", async () => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "suite.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env.NODE_ENV": JSON.stringify("development") })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "../personal-files/test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  writeFileSync(resolve(output, "index.html"), '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B15 D synthetic preferences</title><style>body{margin:0;background:#f5f7fa;font-family:system-ui,sans-serif}#root{padding:16px;max-width:1440px;margin:auto;box-sizing:border-box}</style><body><div id="root"></div><script src="/suite.js"></script></body></html>');
  const server = spawn(process.execPath, ["-e", `const {createServer}=require('node:http');const {createReadStream}=require('node:fs');const {join}=require('node:path');const s=createServer((r,p)=>{if(!['/','/suite.js'].includes(r.url)){p.writeHead(404).end();return}const js=r.url==='/suite.js';p.setHeader('Content-Type',js?'text/javascript':'text/html; charset=utf-8');createReadStream(join(process.argv[1],js?'suite.js':'index.html')).pipe(p)});s.listen(0,'127.0.0.1',()=>process.stdout.write(JSON.stringify({port:s.address().port})+'\\n'));`, output], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise((accept, reject) => { server.once("error", reject); server.stdout.once("data", chunk => accept(JSON.parse(chunk.toString()).port)); });
  let page;
  const layouts = [], screenshots = [];
  try {
    page = orca("tab", "create", "--url", `http://127.0.0.1:${port}/`).browserPageId;
    orca("snapshot", "--page", page); orca("wait", "--page", page, "--text", "当前使用项目默认值");
    const controls = () => evaluate(page, "[...document.querySelectorAll('select')].map(e=>({id:e.id,value:e.value,disabled:e.disabled||e.matches(':disabled')}))");
    let inputs = controls();
    orca("focus", "--page", page, "--element", `#${inputs[0].id}`);
    orca("keypress", "--page", page, "--key", "Tab");
    assert.equal(evaluate(page, "document.activeElement.id"), inputs[1].id);
    const focused = evaluate(page, "({id:document.activeElement.id,hasFocus:document.hasFocus(),matches:document.activeElement.matches(':focus'),outline:getComputedStyle(document.activeElement).outlineStyle,css:[...document.styleSheets].flatMap(s=>[...s.cssRules].map(r=>r.cssText)).filter(r=>r.includes('outline'))})");
    console.log(`Focus evidence: ${JSON.stringify(focused)}`);
    assert.ok(focused.css.some(rule => rule.includes("3px") && rule.includes("solid")));
    if (focused.hasFocus) assert.equal(focused.outline, "solid");
    orca("select", "--page", page, "--element", `#${inputs[0].id}`, "--value", "th");
    orca("select", "--page", page, "--element", `#${inputs[1].id}`, "--value", "vi");
    evaluate(page, "window.__preferencesFixture.setModeWithoutRemount('conflict');true");
    click(page, "保存偏好"); orca("wait", "--page", page, "--text", "你的输入已保留");
    assert.deepEqual(controls().map(value => value.value), ["th", "vi"]);
    click(page, "读取最新版本"); orca("wait", "--page", page, "--text", "请明确选择如何继续");
    assert.deepEqual(controls().map(value => value.value), ["th", "vi"]);
    click(page, "保留我的输入并采用最新版本号"); evaluate(page, "window.__preferencesFixture.setModeWithoutRemount('ready');true");
    evaluate(page, "[...document.querySelectorAll('button')].find(e=>e.textContent==='保存偏好').focus();true");
    orca("keypress", "--page", page, "--key", "Enter"); orca("wait", "--page", page, "--text", "บันทึกการตั้งค่าแล้ว");
    assert.deepEqual(controls().map(value => value.value), ["th", "vi"]); assert.equal(evaluate(page, "window.__preferencesFixture.writes()"), 2);
    for (const locale of ["zh", "en", "id", "th", "vi"]) {
      evaluate(page, `window.__preferencesFixture.locale(${JSON.stringify(locale)});true`);
      orca("wait", "--page", page, "--selector", `section[lang='${locale}']`);
      for (const width of [1440, 390]) {
        orca("viewport", "--page", page, "--width", String(width), "--height", "1000");
        const layout = evaluate(page, "window.__preferencesFixture.layout()"); layouts.push({ locale, ...layout });
        assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []);
        if (["id", "vi"].includes(locale)) {
          const capture = orca("full-screenshot", "--page", page), path = resolve(output, `${locale}-${width}.png`);
          copyFileSync(capture.path, path); screenshots.push(path);
        }
      }
    }
    evaluate(page, "window.__preferencesFixture.mode('loading');true"); orca("wait", "--page", page, "--text", "正在读取个人偏好");
    assert.ok(controls().every(value => value.disabled));
    evaluate(page, "window.__preferencesFixture.switchAccount();true"); orca("wait", "--page", page, "--text", "当前使用项目默认值");
    evaluate(page, "window.__preferencesFixture.resolveOld();true");
    assert.deepEqual(controls().map(value => value.value), ["zh", "id"]);
    evaluate(page, "window.__preferencesFixture.mode('failed');true"); orca("wait", "--page", page, "--text", "暂时无法读取个人偏好");
    assert.ok(controls().every(value => value.disabled));
    evaluate(page, "window.__preferencesFixture.mode('denied');true"); orca("wait", "--page", page, "--text", "会话或访问已失效");
    assert.ok(controls().every(value => value.disabled));
    evaluate(page, "window.__preferencesFixture.mode('ready');window.__preferencesFixture.readonly(true);true");
    orca("wait", "--page", page, "--text", "当前仅可查看个人偏好");
    assert.ok(controls().every(value => value.disabled));
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ syntheticOnly: true, nativeTabEnter: true, cas409RetainsInputs: true,
      identityClearsLateResponse: true, loadingFailureDeniedReadOnly: true, layouts, screenshots }, null, 2));
    console.log(`Evidence: ${resolve(output, "results.json")}`);
  } catch (error) {
    if (page) console.log(JSON.stringify({ snapshot: orca("snapshot", "--page", page), console: orca("console", "--page", page, "--limit", "10") }));
    throw error;
  } finally { try { if (page) orca("tab", "close", "--page", page); } finally { server.kill(); } }
});
