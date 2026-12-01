// Presentation QA only: actual production toolbar, synthetic producer data, no live export endpoint.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../.."), require = createRequire(import.meta.url);
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
const React = require("react"), { renderToString } = require("react-dom/server");
const { StyleProvider, createCache, extractStyle } = require("@ant-design/cssinjs");
const { EnterpriseAuditExportToolbar } = require("./panel.tsx");
const samples = JSON.parse(readFileSync(resolve(repository, "apps/api/src/plugins/ai-itrade/enterprise-audit-export/contract-samples.json"), "utf8"));
const sample = samples.byKind["marketing-task"], cache = createCache();
const cases = [["可导出", {}], ["尚未验证企业授权", { directory: null }], ["超出 500 条", { error: "导出范围超过 500 条，请缩短时间范围或增加精确筛选后重试。" }], ["正在验证并导出", { pending: true }]];
const content = renderToString(React.createElement(StyleProvider, { cache }, React.createElement("main", null,
  React.createElement("h1", null, "企业业务审计导出 · 控件 QA"), React.createElement("p", null, "合成生产样本，仅验证控件呈现；未连接真实导出接口。"),
  cases.map(([title, patch]) => React.createElement("section", { key: title }, React.createElement("h2", null, title),
    React.createElement(EnterpriseAuditExportToolbar, { kind: "marketing-task", query: samples.query, directory: sample.directory,
      canExport: true, pending: false, onExport: () => {}, ...patch }))))));
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Audit export component QA</title><style>${extractStyle(cache, true)}body{margin:0;background:#f5f5f5;color:#1f1f1f;font:14px system-ui,sans-serif}main{max-width:1100px;margin:32px auto;padding:16px}section{margin:20px 0;padding:20px;background:white;border:1px solid #eee;border-radius:8px}h1{font-size:24px}h2{font-size:16px;margin-top:0}.admin-help{color:#595959}@media(max-width:480px){main{margin:0;padding:12px}section{padding:16px}}</style>${content}</html>`;
const server = createServer((_request, response) => { response.setHeader("content-type", "text/html;charset=utf-8"); response.end(html); });
server.listen(0, "127.0.0.1", () => console.log(`http://127.0.0.1:${server.address().port}`));
process.on("SIGINT", () => server.close());
