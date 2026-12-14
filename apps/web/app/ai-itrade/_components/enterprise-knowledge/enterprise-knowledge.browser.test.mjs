import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "../../../../../..");
const artifacts = resolve(repository, ".artifacts/enterprise-knowledge/dist"); mkdirSync(artifacts, { recursive: true });
const output = mkdtempSync(resolve(artifacts, "run-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result;
};
const evaluate = (browser, expression) => {
  const value = orca("eval", "--page", browser, "--expression", expression).result.result;
  try { return JSON.parse(value); } catch { return value; }
};
const click = (browser, label) => evaluate(browser, `(()=>{ const b=[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)}); if(!b||b.disabled)throw Error('Missing enabled button'); b.click(); return true; })()`);
const fill = (browser, label, value) => evaluate(browser, `(()=>{const el=document.querySelector('[aria-label=${JSON.stringify(label)}]');const setter=Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set;setter.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);

test("synthetic actual ReactDOM: source/edit/409/privacy states, responsive layout and native keyboard", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "suite.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"], alias: { "@aij/ui": resolve(repository, "packages/ui/src/index.ts") } },
    plugins: [new webpack.DefinePlugin({ "process.env.NODE_ENV": JSON.stringify("development"), "process.env.NEXT_PUBLIC_API_URL": JSON.stringify("") })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "../personal-files/test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  execFileSync(process.execPath, ["--check", resolve(output, "suite.js")], { encoding: "utf8" });
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B11 D synthetic component verification</title><style>body{margin:0;background:#f5f7fa;font-family:system-ui,sans-serif}#root{padding:16px;max-width:1440px;margin:auto;box-sizing:border-box}</style><body><div id="root"></div><script>addEventListener("error",e=>{document.body.dataset.error=e.message})</script><script src="/suite.js"></script></body></html>');
  // Static synthetic slice only; ephemeral loopback port and exactly two files.
  const server = spawn(process.execPath, ["-e", `const {createServer}=require('node:http');const {createReadStream}=require('node:fs');const {join}=require('node:path');const s=createServer((r,p)=>{const js=r.url==='/suite.js';if(!js&&r.url!=='/'){p.writeHead(404).end();return;}p.setHeader('Content-Type',js?'text/javascript':'text/html; charset=utf-8');createReadStream(join(process.argv[1],js?'suite.js':'index.html')).pipe(p)});s.listen(0,'127.0.0.1',()=>process.stdout.write(JSON.stringify({port:s.address().port})+'\\n'));`, output], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise((accept, reject) => { server.once("error", reject); server.stdout.once("data", chunk => accept(JSON.parse(chunk.toString()).port)); });
  let browser;
  const scenarios = [], layouts = [], screenshots = [];
  const check = async (name, fn) => { await t.test(name, fn); scenarios.push(name); };
  try {
    browser = orca("tab", "create", "--url", `http://127.0.0.1:${port}/`).result.browserPageId;
    orca("snapshot", "--page", browser); orca("wait", "--page", browser, "--text", "合成售后资料");
    await check("default opens documents and model submission remains disabled", () => {
      assert.equal(evaluate(browser, 'document.querySelector("[role=tab][aria-selected=true]").textContent'), "本人资料");
      assert.equal(evaluate(browser, "[...document.querySelectorAll('button')].find(b=>b.textContent==='提交问题').disabled"), true);
    });
    const tab = name => evaluate(browser, `[...document.querySelectorAll('[role=tab]')].find(b=>b.textContent===${JSON.stringify(name)}).click();true`);
    for (const width of [1440, 390]) {
      orca("viewport", "--page", browser, "--width", String(width), "--height", "960");
      const layout = evaluate(browser, "window.__knowledgeFixture.layout()"); layouts.push(layout);
      await check(`${width}px long enterprise/title fits viewport`, () => { assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); });
      const capture = orca("full-screenshot", "--page", browser).result, artifactPath = resolve(output, `${width}.png`);
      copyFileSync(capture.path, artifactPath); screenshots.push(artifactPath);
    }
    const before = evaluate(browser, "window.__knowledgeFixture.refreshes()");
    evaluate(browser, "[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新资料').focus();true");
    orca("keypress", "--page", browser, "--key", "Tab"); orca("keypress", "--page", browser, "--key", "Shift+Tab"); orca("keypress", "--page", browser, "--key", "Enter");
    await check("native Tab and Enter activate refresh once", () => assert.equal(evaluate(browser, "window.__knowledgeFixture.refreshes()"), before + 1));
    tab("词项检索"); fill(browser, "检索内容", "售后响应时限"); click(browser, "检索本人资料"); orca("wait", "--page", browser, "--text", "文本位置 0");
    click(browser, "重新核验并查看来源"); orca("wait", "--page", browser, "--selector", '[role=dialog] pre');
    await check("source text stays visible with collapsed checksum records", () => {
      assert.equal(evaluate(browser, 'document.querySelector("[role=dialog] details").open'), false);
      assert.ok(evaluate(browser, 'document.querySelector("[role=dialog] pre").textContent.length') > 0);
    });
    evaluate(browser, 'document.querySelector("[role=dialog] summary").focus();true');
    orca("keypress", "--page", browser, "--key", "Enter"); orca("wait", "--page", browser, "--selector", '[role=dialog] details[open]');
    await check("source opens with current version/checksum/exact positions", () => assert.equal(evaluate(browser, "document.body.textContent.includes('UTF-16') && document.body.textContent.includes('SHA-256')"), true));
    click(browser, "关闭来源"); tab("本人资料"); click(browser, "编辑 / 停用"); orca("wait", "--page", browser, "--text", "编辑基准版本");
    fill(browser, "资料正文", "未提交的合成人工正文"); click(browser, "保存资料"); orca("wait", "--page", browser, "--text", "未提交内容已保留");
    await check("409 preserves actual controlled textarea", () => assert.equal(evaluate(browser, "document.querySelector('[aria-label=资料正文]').value"), "未提交的合成人工正文"));
    tab("来源问答"); tab("本人资料");
    await check("switching tabs keeps the unsaved draft", () => assert.equal(evaluate(browser, "document.querySelector('[aria-label=资料正文]').value"), "未提交的合成人工正文"));
    evaluate(browser, "window.__knowledgeFixture.switchIdentity();true"); orca("wait", "--page", browser, "--text", "合成售后资料");
    await check("identity key remount clears editor and sources", () => assert.equal(evaluate(browser, "!document.querySelector('[aria-label=资料正文]') && !document.body.textContent.includes('未提交的合成人工正文')"), true));
    for (const [mode, text] of [["empty", "还没有本人资料"], ["failed", "资料服务暂时不可用"], ["denied", "企业或知识权限已变化"]]) {
      evaluate(browser, `window.__knowledgeFixture.mode(${JSON.stringify(mode)});true`); orca("wait", "--page", browser, "--text", text);
      await check(`actual ${mode} state`, () => assert.equal(evaluate(browser, `document.body.textContent.includes(${JSON.stringify(text)})`), true));
    }
    evaluate(browser, "window.__knowledgeFixture.mode('loading');true"); orca("wait", "--page", browser, "--text", "正在核验并读取资料");
    evaluate(browser, "window.__knowledgeFixture.mode('empty');true"); orca("wait", "--page", browser, "--text", "还没有本人资料");
    evaluate(browser, "window.__knowledgeFixture.resolveOld();true");
    await check("late old identity response stays empty", () => assert.equal(evaluate(browser, "document.body.textContent.includes('还没有本人资料') && !document.body.textContent.includes('合成售后资料')"), true));
    evaluate(browser, "window.__knowledgeFixture.mode('ready');window.__knowledgeFixture.readonly(true);true"); orca("wait", "--page", browser, "--text", "资料只读");
    await check("read-only disables document mutation", () => assert.equal(evaluate(browser, "[...document.querySelectorAll('button')].find(b=>b.textContent==='新建文本资料').disabled"), true));
    evaluate(browser, "window.dispatchEvent(new Event('blur'));true"); orca("wait", "--page", browser, "--text", "重新加载当前企业资料");
    await check("blur clears private rows and text", () => assert.equal(evaluate(browser, "!document.body.textContent.includes('合成售后资料')"), true));
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ syntheticOnly: true, scenarios, layouts, screenshots }, null, 2));
    console.log(`Evidence: ${resolve(output, "results.json")}`);
  } catch (error) {
    if (browser) console.log(JSON.stringify({ snapshot: orca("snapshot", "--page", browser).result, error: evaluate(browser, "document.body.dataset.error ?? null"), console: orca("console", "--page", browser, "--limit", "10").result }));
    throw error;
  } finally { try { if (browser) orca("tab", "close", "--page", browser); } finally { server.kill(); } }
});
