/** Component-only browser QA, explicitly synthetic, never a production route/HTTP acceptance.
 * Uses existing offline Next webpack + TypeScript, original UI/theme and real producer fixture. */
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const artifacts = resolve(here, ".artifacts"), repo = resolve(here, "../../../../../../../..");
mkdirSync(artifacts, { recursive: true });
const loader = resolve(artifacts, "loader.cjs");
writeFileSync(loader, `const ts = require('typescript'); module.exports = function(source) {
 if(this.resourcePath.endsWith('.css')) {
   const module = this.resourcePath.endsWith('.module.css'); const names = {}; let css = source;
   if(module) { const locals=source.replace(/:global\\([^)]+\\)/g,''); for(const match of locals.matchAll(/\\.([A-Za-z_][\\w-]*)/g)) { names[match[1]] = 'review-' + match[1]; }
     for(const [from,to] of Object.entries(names)) css = css.replaceAll('.' + from, '.' + to); css = css.replace(/:global\\(([^)]+)\\)/g, '$1'); }
   return 'const s=document.createElement("style");s.textContent='+JSON.stringify(css)+';document.head.append(s);export default '+JSON.stringify(names)+';';
 }
 return ts.transpileModule(source, {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
};`);
writeFileSync(resolve(artifacts, "entry.tsx"), `
import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
import {ConfigProvider, Button, Space} from 'antd';
import {AdminAccessReview} from '../admin-access-review';
import wire from '../fixtures/producer-wire-samples.json';
import {adminTheme} from '${resolve(repo, "apps/web/app/components/admin-api.ts")}';
import '${resolve(repo, "apps/web/app/globals.css")}';
const current = Date.now(), calls = [];
let row = {...wire.detail, state:'pending',revision:1,decision:null,
  id:'R'.repeat(128),createdAt:new Date(current-60000).toISOString(),expiresAt:new Date(current+840000).toISOString()};
const enterprise={enterpriseId:row.enterpriseId,name:'当前授权企业 · 合成样本',workspaceId:row.workspaceId,synthetic:true};
const page=items=>({items,total:items.length,page:1,pageSize:20});
const api={ async enterprises(){return page([enterprise]);},async targets(){return page([row.target]);},
 async requests(){return page([row]);},async detail(){return structuredClone(row);},
 async create(body){calls.push(['create',body]);row={...row,reason:body.reason};return structuredClone(row);},
 async decide(e,r,body){calls.push(['decision',e,r,body]);row={...row,state:body.decision==='approve'?'approved':'returned',revision:2,
 decision:{reviewer:wire.detail.decision.reviewer,decision:body.decision,reason:body.reason,decidedAt:new Date().toISOString()}};return structuredClone(row);}};
window.fixture={calls,api};
function App(){const [identity,setIdentity]=useState('reviewer'),[revision,setRevision]=useState(0);
 const canReview=identity==='reviewer',sysUserId=canReview?wire.detail.decision.reviewer.sysUserId:wire.detail.applicant.sysUserId;
 return <ConfigProvider theme={{...adminTheme,token:{...adminTheme.token,colorPrimary:'#2563eb'}}}><main style={{padding:'24px',maxWidth:1440,margin:'auto'}}>
 <p style={{fontSize:12}}>B16 component fixture · 合成数据 · 非实际 HTTP / 完整 Admin 验收</p>
 <Space wrap style={{marginBottom:24}}><Button onClick={()=>setRevision(v=>v+1)}>同身份刷新宿主</Button><Button onClick={()=>setIdentity(v=>v==='reviewer'?'applicant':'reviewer')}>切换原身份</Button></Space>
 <AdminAccessReview api={api} identityKey={identity} sysUserId={sysUserId} canRequest canReview={canReview} data-revision={revision}/>
 </main></ConfigProvider>}; createRoot(document.getElementById('root')).render(<App/>);
`);
const { webpack } = require("next/dist/compiled/webpack/webpack");
await new Promise((done, fail) => { const compiler = webpack({ mode: "development", devtool: false, entry: resolve(artifacts, "entry.tsx"),
  output: { path: artifacts, filename: "app.js" }, resolve: { extensions: [".tsx", ".ts", ".js", ".json"],
    modules: [resolve(repo, "node_modules"), "node_modules"], alias: { "@aij/ui": resolve(repo, "packages/ui/src/index.ts") } },
  module: { rules: [{ test: /\.(tsx?|css)$/, use: loader }] }, optimization: { minimize: false },
}, (error, stats) => { compiler.close(() => { if (error || stats.hasErrors()) fail(error ?? new Error(stats.toString({ all: false, errors: true }))); else done(); }); }); });
const server = createServer((request, response) => {
  if (request.url === "/app.js") { response.setHeader("Content-Type", "application/javascript"); response.end(readFileSync(resolve(artifacts, "app.js"))); }
  else { response.setHeader("Content-Type", "text/html; charset=utf-8"); response.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1"><title>B16 component QA</title><div id="root"></div><script src="/app.js"></script></html>'); }
});
if (!process.argv.includes("--build-only")) server.listen(3786, "127.0.0.1", () => console.log("Synthetic component QA only: http://127.0.0.1:3786"));
process.on("SIGTERM", () => server.close()); process.on("SIGINT", () => server.close());
