import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

// Resolve only this worktree's dependencies. No producer-root fallback or installation.
const require = createRequire(import.meta.url);
let React, renderToStaticMarkup, RagKnowledgePortal, LakehouseWorkspace;
let unavailable = "";
try {
  const ts = require("typescript");
  React = require("react"); ({ renderToStaticMarkup } = require("react-dom/server"));
  for (const extension of [".ts", ".tsx"]) require.extensions[extension] = (module, filename) => {
    const result = ts.transpileModule(readFileSync(filename, "utf8"), { fileName: filename, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    const errors = result.diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error) ?? [];
    if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, { getCanonicalFileName: f => f, getCurrentDirectory: () => process.cwd(), getNewLine: () => "\n" }));
    module._compile(result.outputText, filename);
  };
  require.extensions[".css"] = module => { module.exports = { __esModule: true, default: new Proxy({}, { get: (_target, property) => String(property) }) }; };
  ({ RagKnowledgePortal, LakehouseWorkspace } = require("./index.ts"));
} catch (error) {
  if (error?.code === "MODULE_NOT_FOUND" && /Cannot find module '(typescript|react|react-dom\/server)'/.test(error.message)) unavailable = "UNAVAILABLE: independent React/TypeScript dependencies are absent";
  else throw error;
}

test("RAG initial render opens only original question owner and keeps catalog/index unmounted", { skip: unavailable || false }, () => {
  const calls = [];
  const owner = name => React.createElement(() => { calls.push(name); return React.createElement("p", null, `original-${name}`); });
  const html = renderToStaticMarkup(React.createElement(RagKnowledgePortal, {
    enterprise: { id: "enterprise-A", name: "合成企业" }, sessionKey: "opaque-session-A",
    questionView: owner("questions"), catalogView: owner("catalog"), indexView: owner("indexes"), advancedView: owner("advanced"), onOpenLakehouse: () => calls.push("navigation"),
  }));
  assert.deepEqual(calls, ["questions"]);
  assert.match(html, /RAG 知识检索/); assert.match(html, /原文问答与历史/);
  assert.match(html, /role="tablist"/); assert.match(html, /知识问答/); assert.match(html, /分块索引/);
  assert.doesNotMatch(html, /original-catalog|original-indexes|original-advanced/);
});

test("lakehouse initial render uses no fabricated totals and does not mount hidden import/correction owners", { skip: unavailable || false }, () => {
  const calls = [];
  const unexpected = () => { calls.push("API_OR_OWNER"); throw new Error("Unexpected render-time action"); };
  const html = renderToStaticMarkup(React.createElement(LakehouseWorkspace, {
    enterprise: { id: "enterprise-A", name: "合成企业" }, sessionKey: "opaque-session-A",
    permissions: { view: true, operate: true, manage: true, query: true },
    catalogApi: new Proxy({}, { get: () => unexpected }), indexApi: new Proxy({}, { get: () => unexpected }),
    catalogView: React.createElement(unexpected), correctionsView: React.createElement(unexpected, { rowId: null }),
  }));
  assert.deepEqual(calls, []); assert.match(html, /数据湖仓/); assert.match(html, /数据治理工作台/);
  assert.match(html, /本页批次无效行/); assert.match(html, /—/);
  assert.doesNotMatch(html, /校验通过率|受影响业务|dwd_|ads_/);
});

test("missing enterprise/session and denied view render no original owner or API", { skip: unavailable || false }, () => {
  const unexpected = () => { throw new Error("An unauthorized owner was rendered"); };
  const base = { enterprise: { id: "enterprise-A", name: "合成企业" }, sessionKey: "opaque-session-A" };
  assert.match(renderToStaticMarkup(React.createElement(RagKnowledgePortal, { ...base, enterprise: null,
    questionView: React.createElement(unexpected), catalogView: React.createElement(unexpected), indexView: React.createElement(unexpected) })), /请先选择/);
  assert.match(renderToStaticMarkup(React.createElement(LakehouseWorkspace, { ...base, permissions: { view: false },
    catalogView: React.createElement(unexpected) })), /当前没有企业资料访问权限/);
});

test("actual supplied correction row opens its owner immediately without a fabricated detail", { skip: unavailable || false }, () => {
  const calls = [];
  const correction = ({rowId}) => { calls.push(rowId); return React.createElement("p", null, "original-row-" + rowId); };
  const html = renderToStaticMarkup(React.createElement(LakehouseWorkspace, {
    enterprise: {id: "enterprise-A", name: "Synthetic"}, sessionKey: "opaque-session-A",
    permissions: {view:true, operate:true, manage:true, query:true}, catalogApi: {}, indexApi: {},
    catalogView: React.createElement(() => { throw Error("Unvisited import mounted"); }),
    correctionsView: React.createElement(correction, {rowId: "server-row-selector"})
  }));
  assert.deepEqual(calls, ["server-row-selector"]); assert.match(html, /original-row-server-row-selector/);
});
