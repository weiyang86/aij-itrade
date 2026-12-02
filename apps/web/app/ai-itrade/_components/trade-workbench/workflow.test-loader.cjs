/* global require, module */
/* eslint-disable @typescript-eslint/no-require-imports -- Webpack invokes CommonJS loaders. */
const ts = require("typescript");
const { createHash } = require("node:crypto");

// Component checks only. Preserve .ts/.tsx parsing and inject the real local CSS.
module.exports = function load(source) {
  if (this.resourcePath.endsWith(".css")) {
    const names = [...new Set([...source.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(match => match[1]))];
    const prefix = "check_" + createHash("sha256").update(this.resourcePath).digest("hex").slice(0, 8);
    const classes = Object.fromEntries(names.map(name => [name, `${prefix}_${name}`]));
    const scoped = source.replace(/\.([a-zA-Z][\w-]*)/g, (_match, name) => `.${classes[name]}`);
    return `const style=document.createElement('style');style.textContent=${JSON.stringify(scoped)};document.head.append(style);export default ${JSON.stringify(classes)};`;
  }
  return ts.transpileModule(source, { fileName: this.resourcePath, compilerOptions: {
    module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
};
