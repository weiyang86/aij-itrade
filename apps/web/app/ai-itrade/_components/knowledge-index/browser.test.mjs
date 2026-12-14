import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { here, repository, require, producer, producerRoot } from "./test-runtime.mjs";

// Real producer serialization of a long-ID saved PDF source with independently hidden file metadata.
const f = producer.createIndexFixture();
f.state.source = { ...f.state.source, title: "长标题知识来源与页码核验".repeat(10), source: { ...f.state.source.source, documentId: "c".repeat(128) },
  authorMemberId: "m".repeat(128), fileId: null, fileChecksum: null, parserVersion: "pdfjs-dist@6.5.438",
  pages: [{ page: 1, start: 0, end: 40 }, { page: 2, start: 40, end: producer.sampleContent.length }] };
const enterpriseId = producer.sampleEnterpriseId, p = { enterpriseId, page: "1", pageSize: "20" };
const detail = await f.service.build(f.request, f.input()), chunks = await f.service.chunks(f.request, detail.id, p);
const samples = JSON.parse(JSON.stringify({ detail, chunks, sources: await f.service.sources(f.request, p), indexes: await f.service.list(f.request, p),
  search: await f.service.search(f.request, { ...p, query: "退款期限是多少" }), chunkSource: await f.service.source(f.request, detail.id, chunks.items[0].id, { enterpriseId }) }));
f.state.withdrawn = true;
samples.emptySources = await f.service.sources(f.request, p); samples.emptyIndexes = await f.service.list(f.request, p);
const artifacts = resolve(here, ".artifacts"); mkdirSync(artifacts, { recursive: true });
const output = mkdtempSync(resolve(artifacts, "component-"));
const { webpack } = require("next/dist/compiled/webpack/webpack");
const orca = (...args) => { const r = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: repository, encoding: "utf8", timeout: 60000 })); assert.equal(r.ok, true, JSON.stringify(r)); return r.result; };
const evaluate = (page, expression) => JSON.parse(orca("eval", "--page", page, "--expression", `({value:(${expression})})`).result).value;
test("component-only producer payloads: responsive long IDs/PDF source, keyboard/focus, readonly/failure and identity lifetime", async t => {
  await new Promise((accept, reject) => webpack({ mode: "development", devtool: false, target: "web", context: repository,
    entry: resolve(here, "browser-fixture.mjs"), output: { path: output, filename: "fixture.js" },
    resolve: { extensions: [".tsx", ".ts", ".mjs", ".js", ".json"], alias: { "@aij/ui": resolve(repository, "packages/ui/src/index.ts") } },
    plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }), __INDEX_BROWSER_SAMPLES__: JSON.stringify(samples) })],
    module: { rules: [{ test: /\.(tsx?|css)$/, exclude: /node_modules/, use: resolve(here, "test-loader.cjs") }] },
  }, (error, stats) => error ? reject(error) : stats.hasErrors() ? reject(new Error(stats.toString({ all: false, errors: true }))) : accept()));
  const html = resolve(output, "index.html");
  writeFileSync(html, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B20-B component only</title><style>body{margin:0;background:#f5f7fa;font-family:system-ui,sans-serif}#root{padding:12px;max-width:1440px;margin:auto}body>p{margin:16px;color:#775822}</style><body><p>组件候选测试 · 实际 producer 序列化 / 合成传输 · 未连接真实授权或数据库</p><div id="root"></div><script src="fixture.js"></script></body></html>');
  const page = orca("tab", "create", "--url", pathToFileURL(html).href).browserPageId;
  const results = [], screenshots = [];
  const check = async (name, fn) => { await t.test(name, fn); results.push(name); };
  try {
    orca("snapshot", "--page", page); orca("wait", "--page", page, "--selector", 'button:not([disabled])');
    const tab = name => evaluate(page, `([...document.querySelectorAll('[role=tab]')].find(b=>b.textContent===${JSON.stringify(name)}).click(), true)`);
    await check("only the search tab is shown initially", () => assert.equal(evaluate(page, 'document.querySelector("[role=tab][aria-selected=true]").textContent'), "检索分块"));
    tab("构建与管理");
    const beforeRecords = evaluate(page, "window.__indexHarness.calls().length");
    await check("source records are initially collapsed", () => assert.equal(evaluate(page, 'document.querySelector("[data-knowledge-records]").open'), false));
    orca("eval", "--page", page, "--expression", 'document.querySelector("[data-knowledge-records] summary").focus(); true');
    orca("keypress", "--page", page, "--key", "Enter"); orca("wait", "--page", page, "--selector", '[data-knowledge-records][open]');
    await check("keyboard reveals source digest without selecting a source or making a request", () => {
      assert.equal(evaluate(page, 'document.querySelector("[data-knowledge-records]").textContent.includes(' + JSON.stringify(samples.sources.items[0].contentDigest) + ')'), true);
      assert.equal(evaluate(page, 'document.querySelector("input[type=radio]").checked'), false);
      assert.equal(evaluate(page, "window.__indexHarness.calls().length"), beforeRecords);
    });
    orca("keypress", "--page", page, "--key", "Enter");
    for (const width of [1440, 390]) {
      orca("viewport", "--page", page, "--width", String(width), "--height", "960");
      const layout = evaluate(page, "window.__indexHarness.layout()");
      await check(`${width}px loaded lists wrap long source IDs`, () => { assert.equal(layout.width, width); assert.ok(layout.scrollWidth <= width); assert.deepEqual(layout.overflow, []); assert.equal(layout.focusRule, true); });
      const screenshot = orca("full-screenshot", "--page", page).path, target = resolve(output, `${width}-loaded.png`); copyFileSync(screenshot, target); screenshots.push(target);
    }
    const query = 'document.getElementById("knowledge-index-query")';
    tab("检索分块");
    orca("eval", "--page", page, "--expression", `${query}.focus(); true`);
    orca("type", "--page", page, "--input", "退款期限是多少");
    const before = evaluate(page, "window.__indexHarness.calls().length");
    orca("keypress", "--page", page, "--key", "Enter"); orca("wait", "--page", page, "--text", "实际命中词");
    await check("native input Enter submits exactly one lexical query", () => { assert.equal(evaluate(page, 'window.__indexHarness.calls().filter(p=>p.includes("/search?")).length'), 1); assert.ok(evaluate(page, "window.__indexHarness.calls().length") > before); });
    orca("eval", "--page", page, "--expression", '[...document.querySelectorAll("button")].find(b=>b.textContent==="定位原文").focus(); true');
    orca("keypress", "--page", page, "--key", "Tab"); orca("keypress", "--page", page, "--key", "Shift+Tab");
    await check("Tab and Shift+Tab return to source trigger", () => assert.equal(evaluate(page, "document.activeElement.textContent"), "定位原文"));
    orca("keypress", "--page", page, "--key", "Enter"); orca("wait", "--page", page, "--selector", '[role=dialog] select');
    const modal = evaluate(page, '({text:document.querySelector("[role=dialog]").textContent, marks:[...document.querySelectorAll("mark")].map(m=>({start:m.dataset.utf16Start,end:m.dataset.utf16End,text:m.textContent}))})');
    await check("exact saved source, paragraph/page references and literal UTF16 highlights", () => { assert.match(modal.text, /仅定位已授权资料文字/); assert.match(modal.text, /原文版本 1/); assert.match(modal.text, /段落 1、2/); assert.ok(modal.marks.length); for (const mark of modal.marks) assert.equal(producer.sampleContent.slice(Number(mark.start), Number(mark.end)), mark.text); });
    orca("eval", "--page", page, "--expression", 'const s=document.querySelector("[role=dialog] select");s.value="2";s.dispatchEvent(new Event("change",{bubbles:true})); true');
    orca("wait", "--page", page, "--text", "精确原文 UTF-16 [40, 800)");
    const layout = evaluate(page, "window.__indexHarness.layout()");
    await check("390px original PDF page slice fits viewport with null file qualification", () => { assert.deepEqual(layout.overflow, []); assert.ok(layout.scrollWidth <= 390); assert.equal(evaluate(page, 'document.querySelector("[role=dialog] pre").textContent'), producer.sampleContent.slice(40, 800)); });
    const sourceScreenshot = orca("full-screenshot", "--page", page).path, sourceTarget = resolve(output, "390-source.png"); copyFileSync(sourceScreenshot, sourceTarget); screenshots.push(sourceTarget);
    orca("eval", "--page", page, "--expression", 'document.querySelector("[role=dialog] select").focus(); true');
    orca("keypress", "--page", page, "--key", "Escape");
    // Background WebViews retain activeElement while :focus also requires OS window focus.
    orca("wait", "--page", page, "--selector", 'body:not(:has([role=dialog]))');
    await check("Escape closes modal and returns focus to source trigger", () => assert.equal(evaluate(page, "document.activeElement.textContent"), "定位原文"));
    orca("eval", "--page", page, "--expression", 'window.__indexHarness.render("readonly"); true'); tab("构建与管理"); orca("wait", "--page", page, "--text", "只读检索");
    await check("query-only has source/search and disabled build", () => assert.equal(evaluate(page, '[...document.querySelectorAll("button")].find(b=>b.textContent==="构建 / 重建所选版本").disabled'), true));
    orca("eval", "--page", page, "--expression", 'window.__indexHarness.render("failure"); true'); orca("wait", "--page", page, "--selector", '[role="alert"]');
    await check("failed load never retains private old lists", () => assert.equal(evaluate(page, 'document.querySelectorAll("input[type=radio]").length'), 0));
    orca("eval", "--page", page, "--expression", 'window.__indexHarness.render("late"); true'); tab("构建与管理"); orca("wait", "--page", page, "--selector", 'input[type="radio"]');
    orca("eval", "--page", page, "--expression", '[...document.querySelectorAll("button")].find(b=>b.textContent==="查看分块").click(); true'); orca("wait", "--page", page, "--text", "核验原文");
    orca("eval", "--page", page, "--expression", '[...document.querySelectorAll("button")].find(b=>b.textContent==="核验原文").click(); true'); orca("wait", "--page", page, "--text", "正在核验精确原文");
    orca("eval", "--page", page, "--expression", 'window.__indexHarness.render("empty","session-B","enterprise-B");window.__indexHarness.release(); true');
    tab("构建与管理"); orca("wait", "--page", page, "--text", "当前没有可访问的来源版本");
    await check("session+enterprise switch drops late source and clears query", () => { assert.equal(evaluate(page, 'document.querySelector("[role=dialog]")===null'), true); assert.equal(evaluate(page, `${query}.value`), ""); });
    writeFileSync(resolve(output, "results.json"), JSON.stringify({ componentOnly: true, producerRoot, results, screenshots }, null, 2));
    console.log(`Component-only browser evidence: ${resolve(output, "results.json")}`);
  } finally { orca("tab", "close", "--page", page); }
});
