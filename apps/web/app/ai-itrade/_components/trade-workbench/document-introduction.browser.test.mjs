import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
const css = [];
require.extensions[".css"] = (module, path) => {
  const source = readFileSync(path, "utf8"), prefix = "b38_" + createHash("sha256").update(path).digest("hex").slice(0, 8);
  const classes = Object.fromEntries([...source.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(match => [match[1], `${prefix}_${match[1]}`]));
  css.push(source.replace(/\.([a-zA-Z][\w-]*)/g, (_match, name) => `.${classes[name]}`));
  module.exports = { __esModule: true, default: classes };
};
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { TradeDocumentIntroduction } = require("./document-introduction.tsx"), styles = require("./trade-workbench.module.css").default;
const output = mkdtempSync(resolve(tmpdir(), "itrade-b38-introduction-"));
function orca(...args) {
  const result = JSON.parse(execFileSync("orca", [...args, "--json"], { cwd: here, encoding: "utf8", timeout: 60000 }));
  assert.equal(result.ok, true, JSON.stringify(result)); return result.result;
}

test("synthetic introduction keeps preview, historical synopsis and evidence usable at 1440/390 with native keyboard controls", () => {
  const document = { id: "synthetic-record", revision: 3, sourceMode: "file", synthetic: true,
    file: { originalName: "合成资料_" + "待核对贸易文件".repeat(12) + ".pdf", mimeType: "application/pdf" },
    draft: { documentType: "other", text: "合成原文，非真实客户内容。\n".repeat(70), fields: [] }, createdAt: "2026-12-01T01:02:03.000Z" };
  const suggestion = { documentType: "invoice", summary: "合成 AI 结果：这是一份发票示例。\n" + "这里完整展示已保存摘要。".repeat(80) + "摘要结束标记",
    fields: [{ id: "amount", label: "金额", value: "合成金额 100 美元", quote: "合成原文", start: 0, end: 4, occurrence: 1 }] };
  const cases = { preview: null, historical: { recognition: { status: "succeeded", sourceRevision: 1, sourceIsCurrent: false }, suggestion },
    current: { recognition: { status: "succeeded", sourceRevision: 3, sourceIsCurrent: true }, suggestion } };
  const files = Object.entries(cases).map(([name, detail]) => {
    const markup = renderToStaticMarkup(React.createElement("main", { className: styles.workbench },
      React.createElement("section", { className: styles.card }, React.createElement("h2", null, "识别文档"), React.createElement(TradeDocumentIntroduction, { document, detail }),
        React.createElement("button", { id: "after-introduction", type: "button", className: styles.button }, "合成验证结束"))));
    const path = resolve(output, name + ".html");
    writeFileSync(path, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B38 合成静态视图验证</title><style>body{margin:0;background:#f5f7fa}#root{padding:16px;max-width:1040px;margin:auto;box-sizing:border-box}.fixture-note{margin:16px;font:14px/1.6 system-ui;color:#775822}' + css.join("\n") + '</style><body><p class="fixture-note">合成静态证据：无真实文件、会话、数据库或模型调用</p><div id="root">' + markup + '</div></body></html>');
    return { name, path };
  });
  const page = orca("tab", "create", "--url", pathToFileURL(files[0].path).href).browserPageId, evidence = [];
  try {
    orca("snapshot", "--page", page);
    for (const { name, path } of files) {
      orca("goto", "--page", page, "--url", pathToFileURL(path).href);
      for (const width of [1440, 390]) {
        orca("viewport", "--page", page, "--width", String(width), "--height", "960");
        const layout = JSON.parse(orca("eval", "--page", page, "--expression", 'JSON.stringify({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll("section,pre,dd,h3")].filter(e=>{const b=e.getBoundingClientRect();return b.right>innerWidth+1||b.left<0}).length})').result);
        assert.ok(layout.scrollWidth <= width, JSON.stringify(layout)); assert.equal(layout.overflow, 0);
        if (name === "preview") {
          orca("focus", "--page", page, "--selector", "pre"); orca("keypress", "--page", page, "--key", "Tab");
          assert.equal(orca("eval", "--page", page, "--expression", "document.activeElement.id").result, "after-introduction");
        } else {
          orca("focus", "--page", page, "--selector", "details summary"); orca("keypress", "--page", page, "--key", "Enter");
          assert.equal(JSON.parse(orca("eval", "--page", page, "--expression", "document.querySelector('details').open").result), true);
          orca("keypress", "--page", page, "--key", "Enter");
        }
        orca("scroll", "--page", page, "--direction", "up", "--amount", "10000");
        const shot = orca("full-screenshot", "--page", page), screenshot = resolve(output, `${name}-${width}.png`);
        copyFileSync(shot.path, screenshot); evidence.push({ name, width, layout, screenshot, keyboard: "passed" });
      }
    }
    writeFileSync(resolve(output, "evidence.json"), JSON.stringify({ syntheticStaticOnly: true, evidence }, null, 2));
    console.log(`B38 synthetic static evidence: ${resolve(output, "evidence.json")}`);
  } finally { orca("tab", "close", "--page", page); }
});
