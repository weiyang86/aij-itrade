/* global require, module */
/* eslint-disable @typescript-eslint/no-require-imports -- Webpack loads CommonJS loaders. */
const ts = require("typescript");

/** Test-only standalone compilation with the installed compiler and real CSS. */
module.exports = function load(source) {
  if (this.resourcePath.endsWith(".css")) {
    const names = [...source.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(match => match[1]);
    return `const style=document.createElement('style');style.textContent=${JSON.stringify(source)};document.head.append(style);export default ${JSON.stringify(Object.fromEntries(names.map(name => [name, name])))};`;
  }
  return ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
};
