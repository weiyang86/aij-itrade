/** Synthetic browser QA only. Actual component/SDK/AntD/CSS, request and data are doubles. */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), folder = dirname(fileURLToPath(import.meta.url));
const repo = resolve(folder, "../../../../../../../.."), artifacts = resolve(folder, ".artifacts");
mkdirSync(artifacts, { recursive: true });
const loader = resolve(artifacts, "loader.cjs");
writeFileSync(loader, `const ts=require('typescript');module.exports=function(source){
 if(this.resourcePath.endsWith('.css')){const names={};let css=source;
 if(this.resourcePath.endsWith('.module.css')){const locals=source.replace(/:global\\([^)]+\\)/g,'');for(const m of locals.matchAll(/\\.([A-Za-z_][\\w-]*)/g))names[m[1]]='ledger-'+m[1];
 for(const [a,b]of Object.entries(names))css=css.replaceAll('.'+a,'.'+b);css=css.replace(/:global\\(([^)]+)\\)/g,'$1');}
 return 'const s=document.createElement("style");s.textContent='+JSON.stringify(css)+';document.head.append(s);export default '+JSON.stringify(names)+';';}
 return ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;};`);
writeFileSync(resolve(artifacts, "entry.tsx"), `
import React,{useState}from'react';import{createRoot}from'react-dom/client';import{ConfigProvider,Button,Space}from'antd';
import{AdminCampaignLeads}from'../admin-campaign-leads';import{createAdminCampaignLeadsApi}from'../api';
import samples from'../fixtures/producer-wire-samples.json';import{adminTheme}from'${resolve(repo, "apps/web/app/components/admin-api.ts")}';
import'${resolve(repo, "apps/web/app/globals.css")}';
let mode='nonempty';const calls=[];const campaign=structuredClone(samples.campaignDetail.data),lead=structuredClone(samples.leadDetail.data);
campaign.campaign.id='C'.repeat(128);campaign.template.heading='贸易活动 · 选定结果版本';lead.lead.id='L'.repeat(128);lead.lead.campaignId=campaign.campaign.id;
const page=(items,p)=>({items,total:items.length?p===1?21:21:0,page:p,pageSize:20});
const api=createAdminCampaignLeadsApi(async path=>{calls.push(path);await new Promise(r=>setTimeout(r,120));
 if(mode==='403')throw{status:403};if(mode==='503')throw{status:503};
 if(path.includes('/enterprises?'))return structuredClone(samples.directory.data);
 if(path.includes('/audit?'))return page([],Number(new URL('http://fixture'+path).searchParams.get('page')));
 if(path.includes('/campaigns?'))return page(mode==='empty'?[]:[campaign.campaign],Number(new URL('http://fixture'+path).searchParams.get('page')));
 if(path.includes('/leads?'))return page(mode==='empty'?[]:[lead.lead],Number(new URL('http://fixture'+path).searchParams.get('page')));
 return path.includes('/campaigns/')?structuredClone(campaign):structuredClone(lead);});
window.fixture={calls,setMode:v=>{mode=v;}};
function App(){const[identity,setIdentity]=useState('original-admin'),[onlyLead,setOnlyLead]=useState(false),[revision,setRevision]=useState(0);
 return<React.StrictMode><ConfigProvider theme={adminTheme}><main style={{padding:24,maxWidth:1440,margin:'auto'}}>
 <p style={{fontSize:12}}>B17 合成组件预览 · 请求与数据为 double · 非真实 Admin HTTP / 集成验收</p>
 <Space wrap style={{marginBottom:24}}><Button onClick={()=>{mode='nonempty';setRevision(v=>v+1)}}>非空场景</Button><Button onClick={()=>{mode='empty';setRevision(v=>v+1)}}>空场景</Button>
 <Button onClick={()=>{mode='503';setRevision(v=>v+1)}}>503 场景</Button><Button onClick={()=>{mode='403';setRevision(v=>v+1)}}>403 场景</Button>
 <Button onClick={()=>setOnlyLead(v=>!v)}>切换线索单权限</Button><Button onClick={()=>setIdentity(v=>v==='original-admin'?'second-admin':'original-admin')}>切换原身份</Button></Space>
 <AdminCampaignLeads api={api} identityKey={identity+revision+onlyLead} allowedKinds={onlyLead?['lead']:['campaign','lead']} initialKind={onlyLead?'lead':'campaign'} initialEnterpriseId={samples.directory.data.enterprises[0].id}
 canViewCampaigns={!onlyLead} canViewLeads canOpenSource={s=>s.kind==='marketing-task'} onOpenSource={s=>calls.push(['trusted-source-callback',s])}/>
 </main></ConfigProvider></React.StrictMode>};createRoot(document.getElementById('root')).render(<App/>);`);
const { webpack } = require("next/dist/compiled/webpack/webpack");
await new Promise((done, fail) => {
  const compiler = webpack({ mode: "development", devtool: false, entry: resolve(artifacts, "entry.tsx"),
    output: { path: artifacts, filename: "app.js" }, resolve: { extensions: [".tsx", ".ts", ".js", ".json"],
      modules: [resolve(repo, "node_modules"), "node_modules"], alias: { "@aij/ui": resolve(repo, "packages/ui/src/index.ts") } },
    module: { rules: [{ test: /\.(tsx?|css)$/, use: loader }] }, optimization: { minimize: false },
  }, (error, stats) => { compiler.close(() => error || stats.hasErrors() ? fail(error ?? new Error(stats.toString({ all: false, errors: true }))) : done()); });
});
const server = createServer((request, response) => {
  if (request.url === "/app.js") { response.setHeader("Content-Type", "application/javascript"); response.end(readFileSync(resolve(artifacts, "app.js"))); }
  else { response.setHeader("Content-Type", "text/html; charset=utf-8"); response.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1"><title>B17 synthetic component QA</title><div id="root"></div><script src="/app.js"></script></html>'); }
});
if (!process.argv.includes("--build-only")) server.listen(3787, "127.0.0.1", () => console.log("Synthetic component QA only: http://127.0.0.1:3787"));
process.on("SIGTERM", () => server.close()); process.on("SIGINT", () => server.close());
