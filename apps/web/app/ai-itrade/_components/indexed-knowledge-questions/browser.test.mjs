// Root/integrated checkout only: dependency-free Worker does not claim this was run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { here, repository, require, samples, producer } from "./test-runtime.mjs";

const artifacts = resolve(here, ".artifacts"); mkdirSync(artifacts, { recursive: true });
const output = mkdtempSync(resolve(artifacts, "component-")), { webpack } = require("next/dist/compiled/webpack/webpack");
const browser = (...args) => {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result.result;
};
const evaluate = (page, expression) => {
  // A fresh lexical evaluation scope keeps repeated fixture selectors from
  // redeclaring const names in the browser's persistent evaluation world.
  const value = browser("eval", "--page", page, "--expression", `({value:(()=>eval(${JSON.stringify(expression)}))()})`).result;
  return (typeof value === "string" ? JSON.parse(value) : value).value;
};
const harness = "window.__indexedQuestionsHarness", query = 'document.getElementById("indexed-knowledge-query")';
test("component-only actual producer:1440/390,Ctrl+Enter,Tab/Escape/focus,loading/empty/failed/readonly/409 and late identity", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "fixture.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"] },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }), __INDEXED_QUESTION_SAMPLES__: JSON.stringify(samples) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "../knowledge-index/test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B21-A component only</title><style>body{margin:0;background:#f5f7fa;font-family:system-ui,sans-serif}#root{padding:12px;max-width:1440px;margin:auto}body>p{margin:16px}</style><body><p>组件候选测试 · 实际 producer / 合成传输 · 未连接真实授权或数据库</p><div id="root"></div><script src="fixture.js"></script></body></html>');
  const page = browser("tab", "create", "--url", pathToFileURL(html).href).browserPageId, results = [], screenshots = [];
  const check = async (name, fn) => { await t.test(name, fn); results.push(name); };
  const render = mode => { evaluate(page, `${harness}.render(${JSON.stringify(mode)});true`); };
  const selectIndex = () => evaluate(page, `const s=document.getElementById("indexed-knowledge-index");s.value=${JSON.stringify(samples.indexes.items[0].id)};s.dispatchEvent(new Event("change",{bubbles:true}));true`);
  const openHistory = () => evaluate(page, '[...document.querySelectorAll("button")].find(b=>b.textContent==="打开问题").click();true');
  const openCitation = () => evaluate(page, '[...document.querySelectorAll("button")].find(b=>b.textContent==="重新核验分块 1 原文").click();true');
  try {
    browser("wait", "--page", page, "--text", "打开问题");
    for (const width of [1440, 390]) {
      browser("viewport", "--page", page, "--width", String(width), "--height", "960");
      const layout = evaluate(page, `${harness}.layout()`);
      await check(`${width}px responsive knowledge panel`, () => { assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); assert.equal(layout.focusRule, true); });
      const target = resolve(output, `${width}-panel.png`); copyFileSync(browser("full-screenshot", "--page", page).path, target); screenshots.push(target);
    }
    selectIndex(); evaluate(page, `${query}.focus();true`); browser("type", "--page", page, "--input", samples.detail.query);
    browser("keypress", "--page", page, "--key", "Ctrl+Enter"); browser("wait", "--page", page, "--text", "检索命中与问答引用分块");
    await check("Ctrl+Enter submits exactly one original question request", () => assert.equal(evaluate(page, `${harness}.calls().filter(c=>c.method==="POST").length`), 1));
    const beforeRecords = evaluate(page, `${harness}.calls().length`);
    await check("answer records start collapsed while answer and exact locations remain visible", () => {
      assert.equal(evaluate(page, 'document.querySelector("[data-knowledge-result] details").open'), false);
      assert.ok(evaluate(page, 'document.querySelector("[data-knowledge-result] article ol").getBoundingClientRect().height') > 0);
    });
    evaluate(page, 'document.querySelector("[data-knowledge-result] summary").focus();true');
    browser("keypress", "--page", page, "--key", "Enter"); browser("wait", "--page", page, "--selector", '[data-knowledge-result] details[open]');
    await check("keyboard expands original IDs and runtime without a new request", () => {
      assert.equal(evaluate(page, 'document.querySelector("[data-knowledge-result] details").textContent.includes(' + JSON.stringify(samples.detail.question.id) + ')'), true);
      assert.equal(evaluate(page, `${harness}.calls().length`), beforeRecords);
    });
    browser("keypress", "--page", page, "--key", "Enter");
    evaluate(page, '[...document.querySelectorAll("button")].find(b=>b.textContent==="重新核验分块 1 原文").focus();true');
    browser("keypress", "--page", page, "--key", "Tab"); browser("keypress", "--page", page, "--key", "Shift+Tab");
    await check("Tab returns to citation trigger", () => assert.equal(evaluate(page, "document.activeElement.textContent"), "重新核验分块 1 原文"));
    browser("keypress", "--page", page, "--key", "Enter"); browser("wait", "--page", page, "--selector", "[role=dialog] pre");
    const modalLayout = evaluate(page, `${harness}.layout()`);
    await check("390px modal carries exact UTF16 chunk and PDF page", () => { assert.ok(modalLayout.scrollWidth <= 390); assert.deepEqual(modalLayout.overflow, []);
      assert.equal(evaluate(page, 'document.querySelector("[role=dialog] pre").textContent'), producer.sampleContent); });
    const target = resolve(output, "390-citation.png"); copyFileSync(browser("full-screenshot", "--page", page).path, target); screenshots.push(target);
    browser("keypress", "--page", page, "--key", "Escape"); browser("wait", "--page", page, "--selector", 'body:not(:has([role=dialog]))');
    await check("Escape closes and restores citation trigger focus", () => assert.equal(evaluate(page, "document.activeElement.textContent"), "重新核验分块 1 原文"));
    render("readonly"); browser("wait", "--page", page, "--text", "当前为只读模式");
    await check("read-only keeps history but disables submit", () => assert.equal(evaluate(page, '[...document.querySelectorAll("button")].find(b=>b.textContent==="提交分块问答").disabled'), true));
    render("loading"); browser("wait", "--page", page, "--selector", '[role=status]');
    await check("loading has no previous private answer", () => assert.equal(evaluate(page, 'document.querySelectorAll("article").length'), 0));
    render("empty"); browser("wait", "--page", page, "--text", "暂无可查询的有效持久索引");
    render("failure"); browser("wait", "--page", page, "--selector", '[role=alert]');
    await check("failed load shows no old indexes", () => assert.equal(evaluate(page, 'document.querySelectorAll("#indexed-knowledge-index option").length'), 1));
    render("conflict"); browser("wait", "--page", page, "--text", "打开问题"); selectIndex(); evaluate(page, `${query}.focus();true`); browser("type", "--page", page, "--input", samples.detail.query);
    browser("keypress", "--page", page, "--key", "Ctrl+Enter"); browser("wait", "--page", page, "--text", "来源、索引或请求内容已变化");
    await check("409 preserves query and requires source reselection", () => { assert.equal(evaluate(page, `${query}.value`), samples.detail.query); assert.equal(evaluate(page, 'document.getElementById("indexed-knowledge-index").value'), ""); });
    render("expired"); browser("wait", "--page", page, "--text", "打开问题"); openHistory(); browser("wait", "--page", page, "--text", "检索命中与问答引用分块"); openCitation();
    browser("wait", "--page", page, "--text", "七天保留期");
    await check("expired citation clears answer, runtime details and source modal", () => {
      assert.equal(evaluate(page, 'document.querySelector("[role=dialog]")===null'), true);
      assert.equal(evaluate(page, 'document.querySelector("[data-knowledge-result] details")===null'), true);
      assert.equal(evaluate(page, '[...document.querySelectorAll("button")].some(b=>b.textContent==="重新核验分块 1 原文")'), false);
    });
    render("late"); browser("wait", "--page", page, "--text", "打开问题"); openHistory(); browser("wait", "--page", page, "--text", "检索命中与问答引用分块"); openCitation();
    browser("wait", "--page", page, "--selector", '[role=status]'); evaluate(page, `${harness}.captureRelease();${harness}.render("empty","session-B","enterprise-B");window.__releaseOldCitation();true`);
    browser("wait", "--page", page, "--text", "暂无可查询的有效持久索引");
    await check("new identity drops old citation and query", () => { assert.equal(evaluate(page, 'document.querySelector("[role=dialog]")===null'), true); assert.equal(evaluate(page, `${query}.value`), ""); });
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ componentOnly: true, results, screenshots }, null, 2));
  } finally { browser("tab", "close", "--page", page); }
});
