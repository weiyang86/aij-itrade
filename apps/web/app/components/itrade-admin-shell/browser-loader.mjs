import ts from "typescript";

export default function loader(source) {
  if (this.resourcePath.endsWith(".css")) {
    const names = [...source.matchAll(/\.(it[A-Z]\w*)/g)].map(match => match[1]);
    return `export default ${JSON.stringify(Object.fromEntries(names.map(name => [name, name])))};`;
  }
  return ts.transpileModule(source, { fileName: this.resourcePath, compilerOptions: {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
}
