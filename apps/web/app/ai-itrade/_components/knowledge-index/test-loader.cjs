/* global require, module */
/* eslint-disable @typescript-eslint/no-require-imports -- Webpack test loader. */
const ts = require("typescript"), crypto = require("node:crypto");
module.exports = function load(source) {
  if (this.resourcePath.endsWith(".css")) {
    const prefix = `test_${crypto.createHash("sha256").update(this.resourcePath).digest("hex").slice(0, 8)}_`;
    const names = [...new Set([...source.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(match => match[1]))];
    const styles = Object.fromEntries(names.map(name => [name, prefix + name]));
    const scoped = source.replace(/\.([a-zA-Z][\w-]*)/g, (_match, name) => `.${styles[name]}`);
    return `const style=document.createElement('style');style.textContent=${JSON.stringify(scoped)};document.head.append(style);export default ${JSON.stringify(styles)};`;
  }
  return ts.transpileModule(source, { fileName: this.resourcePath, compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
};
