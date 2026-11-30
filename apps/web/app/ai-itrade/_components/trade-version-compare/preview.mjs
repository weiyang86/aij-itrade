/** Local file-only React fixture; no HTTP, product API, credentials or model calls.
 * Usage: node <this-file> [output.html]. The generated file is never a product acceptance. */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url), ts = require("typescript");
const modules = [], ids = new Map(), css = [];
function bundle(file) {
  if (ids.has(file)) return ids.get(file);
  const id = modules.length;
  ids.set(file, id); modules.push("");
  let source = readFileSync(file, "utf8");
  if (file.endsWith(".css")) {
    const names = {};
    css.push(source.replace(/\.([a-zA-Z_][\w-]*)/g, (_match, name) => { names[name] = `c${id}_${name}`; return `.${names[name]}`; }));
    modules[id] = `module.exports=${JSON.stringify(names)};`;
    return id;
  }
  if (/\.tsx?$/.test(file)) source = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  source = source.replace(/process\.env\.NODE_ENV/g, '"development"');
  modules[id] = source.replace(/require\(["']([^"']+)["']\)/g, (_match, specifier) => {
    let target;
    if (specifier.startsWith(".")) {
      const path = resolve(dirname(file), specifier);
      target = [path, `${path}.ts`, `${path}.tsx`, `${path}.js`].find(path => {
        try { return !!readFileSync(path); } catch { return false; }
      });
    } else target = require.resolve(specifier, { paths: [dirname(file)] });
    if (!target) throw new Error(`Cannot resolve ${specifier} from ${file}`);
    return `require(${bundle(target)})`;
  });
  return id;
}
const entry = bundle(resolve(here, "trade-version-compare.tsx"));
const react = bundle(require.resolve("react")), client = bundle(require.resolve("react-dom/client"));
const output = resolve(process.argv[2] ?? "/tmp/itrade-b14-e-preview.html");
const app = `const React=require(${react}),{createRoot}=require(${client}),{TradeVersionCompare}=require(${entry});
const h=React.createElement,time="2026-11-30T01:02:03.004Z";
const v=(revision,text,fields)=>({revision,draft:{documentType:revision===1?"invoice":"contract",text,fields},step:1,actorMemberId:"member-"+revision,createdAt:time});
const f=(id,label,value)=>({id,label,value,provenance:"manual"});
const versions=[v(2,"人工更正后的合同正文\\n金额 12000 美元\\n新增交期",[f("amount","金额","12000 美元"),f("new","交期","30 天")]),v(1,"已保存的原合同正文\\n金额 10000 美元",[f("amount","金额","10000 美元"),f("removed","旧条款","原条款")])];
window.previewAccept=true;window.loadCalls=[];
const initial={enterpriseId:"enterprise-A",sessionKey:"session-A",current:{id:"document-A",enterpriseId:"enterprise-A",ownerMemberId:"owner-A",revision:2,sourceMode:"text",file:null,draft:versions[0].draft,step:1,synthetic:true,createdAt:time,updatedAt:time},versions,permissions:{view:true,operate:true},busy:false,dirty:false,conflict:false};
function App(){const [props,setProps]=React.useState(initial),[count,setCount]=React.useState(0);window.changePreview=patch=>setProps(p=>({...p,...patch}));
return h(React.Fragment,null,h("p",null,"本地合成夹具 · 仅验证组件布局与交互 · 无服务端验收"),h("output",{id:"calls"},"宿主调用 "+count),h(TradeVersionCompare,{...props,onLoadDraft:version=>{window.loadCalls.push(version);setCount(n=>n+1);return window.previewAccept;}}));}
createRoot(document.getElementById("root")).render(h(React.StrictMode,null,h(App)));`;
const script = `(function(){const modules={${modules.map((source, id) => `${id}:function(module,exports,require){${source}\n}`).join(",")}},cache={};function require(id){if(cache[id])return cache[id].exports;const module=cache[id]={exports:{}};modules[id](module,module.exports,require);return module.exports;}${app}})();`;
writeFileSync(output, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IT-B14-E local fixture</title><style>body{margin:0;padding:24px;background:#f5f8fc}main{max-width:1200px;margin:auto}@media(max-width:640px){body{padding:12px}}${css.join("\n")}</style><main id="root"></main><script>${script.replace(/<\/script/gi, "<\\/script")}</script></html>`);
console.log(output);
